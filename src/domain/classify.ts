import { merchantKey, normalizeText } from './merchant';
import type {
  ClassifiedTransaction,
  ExclusionReason,
  Flag,
  Overrides,
  Transaction,
} from './types';

/** 補正ルール。すべてユーザーが変更できる前提の既定値 */
export interface RuleSet {
  /** この中項目はカード代金の引き落とし＝カード側の明細と二重計上になるので除外 */
  cardPaymentMinors: string[];
  /** この中項目は使い道が明細に出ない資金（現金・電子マネー）。除外せず「使途不明」に付け替える */
  untrackedMinors: string[];
  /** 内容・メモにこの語を含む支出は投資・資金移動として除外 */
  investmentKeywords: string[];
  /** この額（円）以上の単発支出は生活費の分析から外し、要確認にする。0 で無効 */
  largeThreshold: number;
  /**
   * 購入履歴を持つ口座（Amazon など）。カード側に同額の請求があれば二重計上として
   * カード側を除外する（購入履歴側の方が品目と分類が詳しいため）
   */
  shopAccounts: { institution: string; cardKeywords: string[] }[];
  /** 購入履歴とカード請求の日付のずれの許容日数 */
  duplicateWindowDays: number;
}

export const UNTRACKED_MAJOR = '現金・電子マネー（使途不明）';

export const DEFAULT_RULES: RuleSet = {
  cardPaymentMinors: ['カード引き落とし'],
  untrackedMinors: ['ATM引き出し', '電子マネー'],
  investmentKeywords: ['株式', '投資信託', '証券', 'NISA', 'IDECO'],
  largeThreshold: 1_000_000,
  shopAccounts: [
    { institution: 'Amazon.co.jp', cardKeywords: ['AMAZON'] },
    { institution: '楽天市場(my Rakuten)', cardKeywords: ['ラクテンイチバ', '楽天市場'] },
  ],
  duplicateWindowDays: 10,
};

const DAY = 86_400_000;
const dayDiff = (a: string, b: string) =>
  Math.abs(Date.parse(a) - Date.parse(b)) / DAY;

function baseExclusion(t: Transaction, rules: RuleSet): ExclusionReason | undefined {
  if (!t.isCalcTarget) return 'not-calc-target';
  if (t.isTransfer) return 'transfer';
  if (t.major === '収入') return 'income';
  if (rules.cardPaymentMinors.includes(t.minor)) return 'card-payment';
  if (t.amount < 0) {
    // 「株式会社」「(株)」は社名なので投資キーワードの判定から外す
    const text = normalizeText(`${t.description} ${t.memo}`).replace(/株式会社|\(株\)/g, '');
    if (rules.investmentKeywords.some((k) => text.includes(normalizeText(k)))) return 'investment';
    if (rules.largeThreshold > 0 && -t.amount >= rules.largeThreshold) return 'large-review';
  }
  return undefined;
}

/** 購入履歴口座とカード請求の二重計上を検出し、カード側の取引IDを返す */
export function findShopDuplicates(
  txs: Transaction[],
  rules: RuleSet,
  isCandidate: (t: Transaction) => boolean,
): Set<string> {
  const dup = new Set<string>();
  for (const shop of rules.shopAccounts) {
    // 購入履歴側はクーポン等の値引き（収入扱い）も合算するため、ME の計算対象をそのまま使う
    const shopRows = txs.filter(
      (t) => t.institution === shop.institution && t.isCalcTarget && !t.isTransfer,
    );
    // 照合候補: 個々の購入額と、同日の購入をまとめた額（クーポン等の値引きも合算）
    const pool: { date: string; amount: number; used: boolean }[] = [];
    const byDate = new Map<string, number>();
    for (const r of shopRows) {
      if (r.amount < 0) pool.push({ date: r.date, amount: -r.amount, used: false });
      byDate.set(r.date, (byDate.get(r.date) ?? 0) - r.amount);
    }
    for (const [date, amount] of byDate) {
      if (amount > 0 && !pool.some((p) => p.date === date && p.amount === amount)) {
        pool.push({ date, amount, used: false });
      }
    }
    const keywords = shop.cardKeywords.map(normalizeText);
    const cardRows = txs.filter(
      (t) =>
        t.institution !== shop.institution &&
        t.amount < 0 &&
        isCandidate(t) &&
        keywords.some((k) => normalizeText(t.description).includes(k)),
    );
    for (const c of cardRows) {
      const hit = pool.find(
        (p) => !p.used && p.amount === -c.amount && dayDiff(p.date, c.date) <= rules.duplicateWindowDays,
      );
      if (hit) {
        hit.used = true;
        dup.add(c.id);
      }
    }
  }
  return dup;
}

/** 自己負担割合を掛けた支出額（円未満は四捨五入）。端数処理はここに集約する */
export function applyShare(amountYen: number, share: number): number {
  return Math.round(amountYen * share);
}

export function classify(
  txs: Transaction[],
  overrides: Overrides = {},
  rules: RuleSet = DEFAULT_RULES,
): ClassifiedTransaction[] {
  const base = new Map(txs.map((t) => [t.id, baseExclusion(t, rules)]));
  const duplicates = findShopDuplicates(txs, rules, (t) => base.get(t.id) === undefined);

  const result: ClassifiedTransaction[] = txs.map((t) => {
    const o = overrides[t.id] ?? {};
    let reason: ExclusionReason | undefined = base.get(t.id) ?? (duplicates.has(t.id) ? 'duplicate' : undefined);
    if (o.forceInclude && reason !== 'not-calc-target' && reason !== 'transfer' && reason !== 'income') {
      reason = undefined;
    }
    if (o.exclude) reason = 'manual';

    const untracked = rules.untrackedMinors.includes(t.minor);
    const share = clamp01(o.share ?? 1);
    const gross = -t.amount; // 支出を正に
    const included = reason === undefined;
    const cost = included ? applyShare(gross, share) : 0;
    const flags: Flag[] = [];
    if (untracked && included) {
      flags.push({
        kind: 'untracked-cash',
        message: '現金・電子マネーへの移動。実際の使い道は明細に出ていません',
      });
    }
    return {
      ...t,
      included,
      exclusionReason: reason,
      analysisMajor: untracked ? UNTRACKED_MAJOR : t.major || '未分類',
      analysisMinor: untracked ? t.minor : t.minor || '未分類',
      share,
      cost,
      reimbursable: included && gross > 0 ? gross - cost : 0,
      flags,
    };
  });

  addPatternFlags(result, overrides);
  return result;
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.min(1, Math.max(0, n));
}

/** 同日・同額の決済（立替の可能性）と、同一サービスの月内複数課金に印を付ける */
function addPatternFlags(rows: ClassifiedTransaction[], overrides: Overrides): void {
  const included = rows.filter((r) => r.included && r.amount < 0);

  const sameDay = groupBy(included, (r) => `${r.date}|${r.amount}|${merchantKey(r.description)}`);
  for (const g of sameDay.values()) {
    if (g.length < 2) continue;
    for (const r of g) {
      if (overrides[r.id]?.share !== undefined) continue;
      r.flags.push({
        kind: 'same-amount-pair',
        message: `同じ日に同じ金額の決済が${g.length}件あります。立替なら自己負担割合を設定してください`,
      });
    }
  }

  const subs = groupBy(
    included.filter((r) => r.major === '通信費'),
    (r) => `${r.date.slice(0, 7)}|${r.amount}|${merchantKey(r.description)}`,
  );
  for (const g of subs.values()) {
    if (g.length < 2) continue;
    const institutions = new Set(g.map((r) => r.institution)).size;
    for (const r of g) {
      r.flags.push({
        kind: 'duplicate-charge',
        message: `同じサービスへの同額の課金が今月${g.length}件あります${institutions > 1 ? '（複数のカードから）' : ''}。重複契約がないか確認してください`,
      });
    }
  }
}

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    const list = m.get(k);
    if (list) list.push(it);
    else m.set(k, [it]);
  }
  return m;
}

/**
 * ドメイン型定義。UI・Firebase・ファイル形式に依存しない。
 * 金額はすべて「円の整数」で扱う（浮動小数点の誤差を避けるため）。
 */

/** マネーフォワード ME の1行を正規化したもの */
export interface Transaction {
  /** ME が付与する一意ID。重複排除のキー */
  id: string;
  /** YYYY-MM-DD */
  date: string;
  description: string;
  /** 円・整数。支出は負、収入は正（ME と同じ符号） */
  amount: number;
  institution: string;
  /** 大項目 */
  major: string;
  /** 中項目 */
  minor: string;
  memo: string;
  /** ME の「計算対象」 */
  isCalcTarget: boolean;
  /** ME の「振替」 */
  isTransfer: boolean;
}

export type ExclusionReason =
  | 'not-calc-target'
  | 'transfer'
  | 'income'
  | 'card-payment'
  | 'investment'
  | 'large-review'
  | 'duplicate'
  | 'manual';

export const EXCLUSION_LABELS: Record<ExclusionReason, string> = {
  'not-calc-target': 'ME で計算対象外',
  transfer: 'ME で振替',
  income: '収入',
  'card-payment': 'カード引き落とし（二重計上）',
  investment: '投資・資金移動',
  'large-review': '高額の単発支出（要確認）',
  duplicate: '二重計上の疑い',
  manual: '手動で除外',
};

/** 取引1件ごとの手動補正。取引IDで保持する */
export interface Override {
  /** 自己負担割合（0〜1）。立替で半額回収なら 0.5 */
  share?: number;
  /** true なら分析対象外にする */
  exclude?: boolean;
  /** true なら自動除外を取り消して分析対象に戻す */
  forceInclude?: boolean;
  note?: string;
}

export type Overrides = Record<string, Override>;

/** 補正後の取引 */
export interface ClassifiedTransaction extends Transaction {
  included: boolean;
  exclusionReason?: ExclusionReason;
  /** 分析で使う大項目（使途不明の付け替えなどを反映） */
  analysisMajor: string;
  analysisMinor: string;
  /** 自己負担割合 0〜1 */
  share: number;
  /** 分析上の支出額（円・正の整数）。返金など収入側は負になりうる */
  cost: number;
  /** 立替で回収見込みの額（円・正の整数） */
  reimbursable: number;
  /** 自動で付いた注意フラグ */
  flags: Flag[];
}

export type FlagKind = 'same-amount-pair' | 'duplicate-charge' | 'untracked-cash';

export interface Flag {
  kind: FlagKind;
  message: string;
}

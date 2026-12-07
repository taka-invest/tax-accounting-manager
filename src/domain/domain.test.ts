import { describe, expect, it } from 'vitest';
import { byMajor, summarize } from './aggregate';
import { applyShare, classify, UNTRACKED_MAJOR } from './classify';
import { merchantKey } from './merchant';
import { mergeTransactions, MfCsvError, parseCsv, parseMfCsv, parseYen } from './parseMfCsv';
import { rankPriorities } from './priority';

// すべて架空のデータ
const HEADER = '"計算対象","日付","内容","金額（円）","保有金融機関","大項目","中項目","メモ","振替","ID"';
const row = (
  id: string,
  date: string,
  desc: string,
  amount: number,
  inst: string,
  major: string,
  minor: string,
  opts: { calc?: 0 | 1; transfer?: 0 | 1; memo?: string } = {},
) =>
  `"${opts.calc ?? 1}","${date}","${desc}","${amount}","${inst}","${major}","${minor}","${opts.memo ?? ''}","${opts.transfer ?? 0}","${id}"`;

const csv = (...rows: string[]) => [HEADER, ...rows].join('\r\n') + '\r\n';

describe('parseCsv / parseMfCsv', () => {
  it('引用符内のカンマ・改行・"" を扱える', () => {
    expect(parseCsv('a,"b,c","d\n""e"""\r\nx,y,z')).toEqual([
      ['a', 'b,c', 'd\n"e"'],
      ['x', 'y', 'z'],
    ]);
  });

  it('ME の列を見出し名で読み、型を正規化する', () => {
    const [t] = parseMfCsv(csv(row('A1', '2026/11/3', 'カフェ', -480, 'テストカード', '食費', 'カフェ')));
    expect(t).toEqual({
      id: 'A1',
      date: '2026-11-03',
      description: 'カフェ',
      amount: -480,
      institution: 'テストカード',
      major: '食費',
      minor: 'カフェ',
      memo: '',
      isCalcTarget: true,
      isTransfer: false,
    });
  });

  it('ME 以外の CSV は分かりやすいエラーにする', () => {
    expect(() => parseMfCsv('日付,金額\n2026/11/01,100\n')).toThrow(MfCsvError);
  });

  it('金額は整数のみ受け付ける', () => {
    expect(parseYen('-1,234')).toBe(-1234);
    expect(parseYen('５００')).toBe(500);
    expect(() => parseYen('12.5')).toThrow(MfCsvError);
  });

  it('同じIDは後から読んだ方で上書きして重複させない', () => {
    const a = parseMfCsv(csv(row('X', '2026/11/01', '旧', -100, 'c', '食費', '外食')));
    const b = parseMfCsv(csv(row('X', '2026/11/01', '新', -100, 'c', '食費', 'カフェ')));
    const merged = mergeTransactions(a, b);
    expect(merged).toHaveLength(1);
    expect(merged[0].minor).toBe('カフェ');
  });
});

describe('classify', () => {
  const txs = parseMfCsv(
    csv(
      row('inc', '2026/11/10', '給与', 300000, '銀行', '収入', '給与'),
      row('off', '2026/11/10', '積立', -50000, 'カード', '未分類', '未分類', { calc: 0 }),
      row('trf', '2026/11/10', '振替', -10000, '銀行', '現金・カード', '電子マネー', { transfer: 1 }),
      row('card', '2026/11/10', 'カード代金', -20000, '銀行', '現金・カード', 'カード引き落とし'),
      row('inv', '2026/11/11', '振込', -2000000, '銀行', 'その他', '事業経費', { memo: '株式の購入資金' }),
      row('corp', '2026/11/11', 'テスト電力株式会社', -8000, 'カード', '水道・光熱費', '電気代'),
      row('big', '2026/11/12', '高額品', -1500000, 'カード', '特別な支出', '家具・家電'),
      row('atm', '2026/11/12', 'カ-ド出金', -30000, '銀行', '現金・カード', 'ATM引き出し'),
      row('shopA', '2026/11/01', '本', -1200, 'Amazon.co.jp', '教養・教育', '書籍'),
      row('cardA', '2026/11/04', 'ＡＭＡＺＯＮ．ＣＯ．ＪＰ', -1200, 'カード', '教養・教育', '書籍'),
      row('shopR1', '2026/11/02', '品1', -3000, '楽天市場(my Rakuten)', '日用品', '日用品'),
      row('shopR2', '2026/11/02', 'クーポン', 300, '楽天市場(my Rakuten)', '収入', '一時所得'),
      row('cardR', '2026/11/05', '店 ラクテンイチバ123456', -2700, 'カード', '日用品', '日用品'),
      row('trainA', '2026/11/20', 'スマ-トイ-エツクス', -10001, 'カード', '交通費', '電車'),
      row('trainB', '2026/11/20', 'スマ-トイ-エツクス', -10001, 'カード', '交通費', '電車'),
      row('subA', '2026/11/09', 'OPENAI *CHATGPT 1234567', -3000, 'カード1', '通信費', '情報サービス'),
      row('subB', '2026/11/19', 'OPENAI *CHAT', -3000, 'カード2', '通信費', '情報サービス'),
    ),
  );
  const get = (rows: ReturnType<typeof classify>, id: string) => rows.find((r) => r.id === id)!;

  it('ME の計算対象外・振替・収入・カード引き落としを除外する', () => {
    const rows = classify(txs);
    expect(get(rows, 'inc').exclusionReason).toBe('income');
    expect(get(rows, 'off').exclusionReason).toBe('not-calc-target');
    expect(get(rows, 'trf').exclusionReason).toBe('transfer');
    expect(get(rows, 'card').exclusionReason).toBe('card-payment');
  });

  it('投資資金はメモから判定し、「株式会社」は誤判定しない', () => {
    const rows = classify(txs);
    expect(get(rows, 'inv').exclusionReason).toBe('investment');
    expect(get(rows, 'corp').included).toBe(true);
  });

  it('100万円以上の単発支出は要確認として除外する', () => {
    expect(get(classify(txs), 'big').exclusionReason).toBe('large-review');
  });

  it('ATM・電子マネーは除外せず使途不明に付け替える', () => {
    const atm = get(classify(txs), 'atm');
    expect(atm.included).toBe(true);
    expect(atm.analysisMajor).toBe(UNTRACKED_MAJOR);
    expect(atm.flags.map((f) => f.kind)).toContain('untracked-cash');
  });

  it('購入履歴とカード請求の二重計上はカード側を除外する（値引きの合算も照合）', () => {
    const rows = classify(txs);
    expect(get(rows, 'cardA').exclusionReason).toBe('duplicate');
    expect(get(rows, 'shopA').included).toBe(true);
    expect(get(rows, 'cardR').exclusionReason).toBe('duplicate');
  });

  it('自己負担割合を掛け、回収見込みを分けて持つ（円未満は四捨五入）', () => {
    const rows = classify(txs, { trainA: { share: 0.5 }, trainB: { share: 0.5 } });
    expect(get(rows, 'trainA').cost).toBe(5001); // 5000.5 → 5001
    expect(get(rows, 'trainA').reimbursable).toBe(5000);
    expect(applyShare(10001, 0.5)).toBe(5001);
  });

  it('同日同額の決済に印を付け、割合を設定すると消える', () => {
    expect(get(classify(txs), 'trainA').flags.map((f) => f.kind)).toContain('same-amount-pair');
    const set = classify(txs, { trainA: { share: 0.5 } });
    expect(get(set, 'trainA').flags.map((f) => f.kind)).not.toContain('same-amount-pair');
  });

  it('同じサービスへの同額課金が月内に複数あれば印を付ける', () => {
    const rows = classify(txs);
    expect(get(rows, 'subA').flags.map((f) => f.kind)).toContain('duplicate-charge');
  });

  it('手動の除外と、自動除外の取り消しができる', () => {
    const rows = classify(txs, { corp: { exclude: true }, big: { forceInclude: true } });
    expect(get(rows, 'corp').exclusionReason).toBe('manual');
    expect(get(rows, 'big').included).toBe(true);
  });

  it('集計: 月平均・大項目・回収見込み', () => {
    const rows = classify(txs, { trainA: { share: 0.5 }, trainB: { share: 0.5 } });
    const s = summarize(rows);
    expect(s.monthCount).toBe(1);
    expect(s.reimbursable).toBe(10000);
    expect(s.income).toBe(300300); // ME で「収入」に分類されたクーポン値引きも含む
    const majors = byMajor(rows).map((m) => m.major);
    expect(majors[0]).toBe(UNTRACKED_MAJOR); // 30,000 が最大
    expect(s.totalCost).toBe(byMajor(rows).reduce((a, m) => a + m.total, 0));
  });

  it('優先度は 月平均 × 重み で並び、重みは上書きできる', () => {
    const rows = classify(txs, { trainA: { share: 0.5 }, trainB: { share: 0.5 } });
    const ranked = rankPriorities(rows);
    expect(ranked[0].major).toBe(UNTRACKED_MAJOR);
    const train = ranked.find((p) => p.minor === '電車')!;
    expect(train.score).toBe(Math.round(10002 * 0.5));
    const over = rankPriorities(rows, { [train.key]: 'high' }).find((p) => p.minor === '電車')!;
    expect(over.score).toBe(10002);
  });
});

describe('merchantKey', () => {
  it('課金明細の表記ゆれを同じキーにまとめる', () => {
    expect(merchantKey('OPENAI *CHATGPT SUBSCR 4158799686')).toBe(merchantKey('OPENAI *CHAT'));
    expect(merchantKey('VISA国内利用 VS APPLE COM BILL')).toBe('APPLE');
  });
});

import type { Transaction } from './types';

/** ME の CSV 見出し（列順は変わっても見出し名で拾う） */
const HEADERS = {
  calc: '計算対象',
  date: '日付',
  description: '内容',
  amount: '金額（円）',
  institution: '保有金融機関',
  major: '大項目',
  minor: '中項目',
  memo: 'メモ',
  transfer: '振替',
  id: 'ID',
} as const;

export class MfCsvError extends Error {}

/** RFC 4180 相当の CSV 分解（引用符・改行・"" エスケープ対応） */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

/** 金額文字列を円の整数に。カンマや全角を許容し、整数でなければエラー */
export function parseYen(raw: string): number {
  const s = raw.normalize('NFKC').replace(/[,円\s]/g, '');
  if (!/^-?\d+$/.test(s)) throw new MfCsvError(`金額を整数として読めません: "${raw}"`);
  return Number(s);
}

function parseDate(raw: string): string {
  const m = raw.trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (!m) throw new MfCsvError(`日付を読めません: "${raw}"`);
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

/** ME の「収入・支出詳細」CSV（文字列化済み）を取引配列に変換する */
export function parseMfCsv(text: string): Transaction[] {
  const rows = parseCsv(text);
  if (rows.length === 0) throw new MfCsvError('CSV が空です');
  const header = rows[0].map((h) => h.trim());
  const idx = {} as Record<keyof typeof HEADERS, number>;
  for (const [key, name] of Object.entries(HEADERS) as [keyof typeof HEADERS, string][]) {
    const i = header.indexOf(name);
    if (i < 0) {
      throw new MfCsvError(
        `マネーフォワード ME の「収入・支出詳細」CSV ではないようです（列「${name}」がありません）`,
      );
    }
    idx[key] = i;
  }
  return rows.slice(1).map((r, n) => {
    const get = (k: keyof typeof HEADERS) => (r[idx[k]] ?? '').trim();
    try {
      const id = get('id');
      if (!id) throw new MfCsvError('ID が空です');
      return {
        id,
        date: parseDate(get('date')),
        description: get('description'),
        amount: parseYen(get('amount')),
        institution: get('institution'),
        major: get('major'),
        minor: get('minor'),
        memo: get('memo'),
        isCalcTarget: get('calc') === '1',
        isTransfer: get('transfer') === '1',
      };
    } catch (e) {
      throw new MfCsvError(`${n + 2} 行目: ${(e as Error).message}`);
    }
  });
}

/** 複数ファイルの取引をIDで統合する。後から読んだものを優先（ME 側の再分類を反映） */
export function mergeTransactions(...lists: Transaction[][]): Transaction[] {
  const map = new Map<string, Transaction>();
  for (const list of lists) for (const t of list) map.set(t.id, t);
  return [...map.values()].sort((a, b) =>
    a.date === b.date ? a.id.localeCompare(b.id) : b.date.localeCompare(a.date),
  );
}

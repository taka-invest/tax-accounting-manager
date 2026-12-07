import { merchantKey } from './merchant';
import type { ClassifiedTransaction, ExclusionReason } from './types';

export interface Period {
  from: string;
  to: string;
  /** データに含まれる月（YYYY-MM）の一覧。昇順 */
  months: string[];
}

export function periodOf(rows: ClassifiedTransaction[]): Period | null {
  if (rows.length === 0) return null;
  const dates = rows.map((r) => r.date).sort();
  const months = [...new Set(dates.map((d) => d.slice(0, 7)))].sort();
  return { from: dates[0], to: dates[dates.length - 1], months };
}

export interface Summary {
  totalCost: number;
  monthlyAverage: number;
  monthCount: number;
  income: number;
  reimbursable: number;
  excluded: { reason: ExclusionReason; amount: number; count: number }[];
}

/** 月平均は「データに含まれる月数」で割る。端数は四捨五入 */
export function summarize(rows: ClassifiedTransaction[]): Summary {
  const period = periodOf(rows);
  const monthCount = period?.months.length ?? 0;
  const totalCost = sum(rows.filter((r) => r.included).map((r) => r.cost));
  const income = sum(rows.filter((r) => r.exclusionReason === 'income' && r.amount > 0).map((r) => r.amount));
  const reimbursable = sum(rows.map((r) => r.reimbursable));
  const ex = new Map<ExclusionReason, { amount: number; count: number }>();
  for (const r of rows) {
    if (r.included || !r.exclusionReason || r.exclusionReason === 'income') continue;
    const e = ex.get(r.exclusionReason) ?? { amount: 0, count: 0 };
    e.amount += Math.abs(r.amount);
    e.count += 1;
    ex.set(r.exclusionReason, e);
  }
  return {
    totalCost,
    monthlyAverage: monthCount ? Math.round(totalCost / monthCount) : 0,
    monthCount,
    income,
    reimbursable,
    excluded: [...ex.entries()]
      .map(([reason, v]) => ({ reason, ...v }))
      .sort((a, b) => b.amount - a.amount),
  };
}

export interface CategoryTotal {
  major: string;
  minor?: string;
  total: number;
  monthlyAverage: number;
  count: number;
}

export function byMajor(rows: ClassifiedTransaction[]): CategoryTotal[] {
  return groupTotals(rows, (r) => r.analysisMajor).map(({ key, ...v }) => ({ major: key, ...v }));
}

export function byMinor(rows: ClassifiedTransaction[]): CategoryTotal[] {
  return groupTotals(rows, (r) => `${r.analysisMajor}\u0000${r.analysisMinor}`).map(({ key, ...v }) => {
    const [major, minor] = key.split('\u0000');
    return { major, minor, ...v };
  });
}

export interface MerchantTotal {
  merchant: string;
  sample: string;
  major: string;
  total: number;
  count: number;
  /** 何か月に出現したか */
  monthsSeen: number;
}

export function byMerchant(rows: ClassifiedTransaction[]): MerchantTotal[] {
  const inc = rows.filter((r) => r.included);
  const m = new Map<string, ClassifiedTransaction[]>();
  for (const r of inc) {
    const k = merchantKey(r.description);
    m.set(k, [...(m.get(k) ?? []), r]);
  }
  return [...m.entries()]
    .map(([merchant, list]) => ({
      merchant,
      sample: list[0].description,
      major: list[0].analysisMajor,
      total: sum(list.map((r) => r.cost)),
      count: list.length,
      monthsSeen: new Set(list.map((r) => r.date.slice(0, 7))).size,
    }))
    .filter((x) => x.total > 0)
    .sort((a, b) => b.total - a.total);
}

/** 月 × 大項目の行列（月次推移グラフ用） */
export function monthlyByMajor(rows: ClassifiedTransaction[]): {
  months: string[];
  majors: string[];
  values: Record<string, Record<string, number>>;
} {
  const period = periodOf(rows);
  const months = period?.months ?? [];
  const values: Record<string, Record<string, number>> = {};
  for (const m of months) values[m] = {};
  for (const r of rows) {
    if (!r.included) continue;
    const m = r.date.slice(0, 7);
    values[m][r.analysisMajor] = (values[m][r.analysisMajor] ?? 0) + r.cost;
  }
  const majors = byMajor(rows).map((c) => c.major);
  return { months, majors, values };
}

function groupTotals(rows: ClassifiedTransaction[], key: (r: ClassifiedTransaction) => string) {
  const monthCount = periodOf(rows)?.months.length ?? 0;
  const m = new Map<string, { total: number; count: number }>();
  for (const r of rows) {
    if (!r.included) continue;
    const k = key(r);
    const e = m.get(k) ?? { total: 0, count: 0 };
    e.total += r.cost;
    e.count += 1;
    m.set(k, e);
  }
  return [...m.entries()]
    .map(([k, v]) => ({
      key: k,
      total: v.total,
      count: v.count,
      monthlyAverage: monthCount ? Math.round(v.total / monthCount) : 0,
    }))
    .filter((x) => x.total > 0)
    .sort((a, b) => b.total - a.total);
}

export function sum(ns: number[]): number {
  return ns.reduce((a, b) => a + b, 0);
}

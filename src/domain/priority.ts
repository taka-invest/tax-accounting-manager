import { byMinor } from './aggregate';
import { UNTRACKED_MAJOR } from './classify';
import type { ClassifiedTransaction } from './types';

/**
 * 見直し優先度。
 *   優先度スコア = 月平均支出 × 見直しやすさの重み
 * 重みは「削減できる割合」ではなく、並べ替えのための目安。ユーザーが変更できる。
 */
export type Ease = 'high' | 'mid' | 'low';
export const EASE_WEIGHT: Record<Ease, number> = { high: 1, mid: 0.5, low: 0.2 };
export const EASE_LABEL: Record<Ease, string> = { high: '高', mid: '中', low: '低' };

export type CostType = 'fixed' | 'variable';
export const COST_TYPE_LABEL: Record<CostType, string> = { fixed: '固定費', variable: '変動費' };

/** 既定の見直しやすさ（大項目単位、中項目で上書き） */
const EASE_BY_MAJOR: Record<string, Ease> = {
  '趣味・娯楽': 'high',
  '衣服・美容': 'high',
  交際費: 'high',
  特別な支出: 'high',
  [UNTRACKED_MAJOR]: 'high',
  通信費: 'mid',
  保険: 'mid',
  交通費: 'mid',
  食費: 'mid',
  日用品: 'mid',
  '教養・教育': 'mid',
  自動車: 'mid',
  '健康・医療': 'mid',
  '水道・光熱費': 'low',
  住宅: 'low',
  '税・社会保障': 'low',
};
const EASE_BY_MINOR: Record<string, Ease> = {
  外食: 'high',
  カフェ: 'high',
  食料品: 'mid',
  医療費: 'low',
  薬: 'mid',
};

/** 契約で毎月ほぼ決まって出ていく支出 */
const FIXED_MAJORS = new Set(['住宅', '水道・光熱費', '通信費', '保険', '税・社会保障']);

export function defaultEase(major: string, minor?: string): Ease {
  return (minor && EASE_BY_MINOR[minor]) || EASE_BY_MAJOR[major] || 'mid';
}

export function costType(major: string): CostType {
  return FIXED_MAJORS.has(major) ? 'fixed' : 'variable';
}

export interface PriorityItem {
  key: string;
  major: string;
  minor: string;
  monthlyAverage: number;
  total: number;
  count: number;
  ease: Ease;
  costType: CostType;
  score: number;
  /** 合計に占める割合（0〜1） */
  share: number;
}

export function priorityKey(major: string, minor: string): string {
  return `${major}/${minor}`;
}

export function rankPriorities(
  rows: ClassifiedTransaction[],
  easeOverrides: Record<string, Ease> = {},
): PriorityItem[] {
  const cats = byMinor(rows);
  const grand = cats.reduce((a, c) => a + c.total, 0) || 1;
  return cats
    .map((c) => {
      const minor = c.minor ?? '';
      const key = priorityKey(c.major, minor);
      const ease = easeOverrides[key] ?? defaultEase(c.major, minor);
      return {
        key,
        major: c.major,
        minor,
        monthlyAverage: c.monthlyAverage,
        total: c.total,
        count: c.count,
        ease,
        costType: costType(c.major),
        score: Math.round(c.monthlyAverage * EASE_WEIGHT[ease]),
        share: c.total / grand,
      };
    })
    .sort((a, b) => b.score - a.score || b.monthlyAverage - a.monthlyAverage);
}

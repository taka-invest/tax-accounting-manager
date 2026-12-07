/**
 * ブラウザ内保存（localStorage）。
 * 保存するのは「補正設定」だけ（取引ID・割合・メモ）。取引の明細そのものは保存しない。
 * 将来 Firestore 等に差し替えられるよう、読み書きはこのモジュールに閉じ込める。
 */
import type { Overrides } from '../domain/types';
import type { Ease } from '../domain/priority';

const KEY = 'tam.settings.v1';

export interface Settings {
  schemaVersion: 1;
  overrides: Overrides;
  ease: Record<string, Ease>;
}

const EMPTY: Settings = { schemaVersion: 1, overrides: {}, ease: {} };

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const v = JSON.parse(raw) as Partial<Settings>;
    if (v.schemaVersion !== 1) return EMPTY;
    return { schemaVersion: 1, overrides: v.overrides ?? {}, ease: v.ease ?? {} };
  } catch {
    return EMPTY;
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function clearSettings(): void {
  localStorage.removeItem(KEY);
}

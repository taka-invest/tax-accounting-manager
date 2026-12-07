const yenFmt = new Intl.NumberFormat('ja-JP');
export const yen = (n: number) => `${yenFmt.format(n)}円`;
export const man = (n: number) =>
  Math.abs(n) >= 10000 ? `${(n / 10000).toFixed(1)}万円` : yen(n);
export const pct = (r: number) => `${(r * 100).toFixed(1)}%`;
export const monthLabel = (ym: string) => `${Number(ym.slice(0, 4))}年${Number(ym.slice(5, 7))}月`;

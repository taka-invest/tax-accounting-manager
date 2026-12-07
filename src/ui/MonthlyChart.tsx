import { useState } from 'react';
import { man, monthLabel, yen } from './format';

const SERIES = 7; // 上位6項目 + その他（カテゴリ色は8色まで。順番固定）
const OTHER = 'その他の項目';

/** 月次の積み上げ棒。色は項目（全期間の合計順）に固定し、月で塗り替えない */
export function MonthlyChart({
  months,
  majors,
  values,
}: {
  months: string[];
  majors: string[];
  values: Record<string, Record<string, number>>;
}) {
  const [hover, setHover] = useState<{ m: string; s: string } | null>(null);
  const top = majors.slice(0, SERIES - 1);
  const series = majors.length > top.length ? [...top, OTHER] : top;
  const stacks = months.map((m) => {
    const v = values[m] ?? {};
    const segs = top.map((s) => ({ s, v: Math.max(0, v[s] ?? 0) }));
    if (series.includes(OTHER)) {
      const rest = Object.entries(v)
        .filter(([k]) => !top.includes(k))
        .reduce((a, [, n]) => a + Math.max(0, n), 0);
      segs.push({ s: OTHER, v: rest });
    }
    return { m, segs, total: segs.reduce((a, x) => a + x.v, 0) };
  });
  const max = Math.max(1, ...stacks.map((s) => s.total));
  const W = 1080;
  const H = 300;
  const pad = { l: 56, r: 8, t: 8, b: 28 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const bw = Math.min(56, (iw / Math.max(1, months.length)) * 0.5);
  const ticks = niceTicks(max);
  const y = (v: number) => pad.t + ih - (v / ticks[ticks.length - 1]) * ih;

  return (
    <figure className="chart">
      <ul className="legend">
        {series.map((s, i) => (
          <li key={s}>
            <span className="swatch" style={{ background: `var(--series-${i + 1})` }} />
            {s}
          </li>
        ))}
      </ul>
      <div className="chart-plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="月別の生活費（項目別の積み上げ）">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'axis' : 'grid'} />
              <text x={pad.l - 6} y={y(t)} dy="0.32em" textAnchor="end" className="tick">
                {man(t)}
              </text>
            </g>
          ))}
          {stacks.map((st, i) => {
            const cx = pad.l + (iw / months.length) * (i + 0.5);
            let acc = 0;
            return (
              <g key={st.m}>
                {st.segs.map((seg, j) => {
                  if (seg.v <= 0) return null;
                  const y0 = y(acc);
                  acc += seg.v;
                  const y1 = y(acc);
                  const h = Math.max(0, y0 - y1 - 2); // 2px の区切り
                  const isTop = j === st.segs.length - 1 || st.segs.slice(j + 1).every((x) => x.v <= 0);
                  return (
                    <rect
                      key={seg.s}
                      x={cx - bw / 2}
                      y={y1}
                      width={bw}
                      height={h}
                      rx={isTop ? 4 : 0}
                      fill={`var(--series-${series.indexOf(seg.s) + 1})`}
                      opacity={hover && (hover.m !== st.m || hover.s !== seg.s) ? 0.45 : 1}
                      onMouseEnter={() => setHover({ m: st.m, s: seg.s })}
                      onMouseLeave={() => setHover(null)}
                    />
                  );
                })}
                <text x={cx} y={H - 8} textAnchor="middle" className="tick">
                  {monthLabel(st.m).replace(/^\d+年/, '')}
                </text>
              </g>
            );
          })}
        </svg>
        {hover && (
          <div className="tooltip chart-tooltip" role="tooltip">
            <strong>{monthLabel(hover.m)}</strong>
            <span>
              {hover.s}: {yen(stacks.find((s) => s.m === hover.m)!.segs.find((x) => x.s === hover.s)!.v)}
            </span>
            <span>月合計: {yen(stacks.find((s) => s.m === hover.m)!.total)}</span>
          </div>
        )}
      </div>
    </figure>
  );
}

function niceTicks(max: number): number[] {
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = 0; v <= max + step * 0.999; v += step) out.push(Math.round(v));
  return out;
}

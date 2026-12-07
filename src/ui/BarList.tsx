import { useState } from 'react';
import { yen } from './format';

export interface BarItem {
  key: string;
  label: string;
  sublabel?: string;
  value: number;
  tooltip: string[];
}

/** 横棒の順位表示（単一系列）。値と名前はテキスト色、棒は系列色 */
export function BarList({ items, ariaLabel }: { items: BarItem[]; ariaLabel: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="barlist" aria-label={ariaLabel}>
      {items.map((it) => (
        <li
          key={it.key}
          className={hover === it.key ? 'is-hover' : ''}
          onMouseEnter={() => setHover(it.key)}
          onMouseLeave={() => setHover(null)}
          onFocus={() => setHover(it.key)}
          onBlur={() => setHover(null)}
          tabIndex={0}
        >
          <span className="barlist-label">
            {it.label}
            {it.sublabel && <small>{it.sublabel}</small>}
          </span>
          <span className="barlist-track">
            <span className="barlist-bar" style={{ width: `${(it.value / max) * 100}%` }} />
          </span>
          <span className="barlist-value">{yen(it.value)}</span>
          {hover === it.key && (
            <span className="tooltip" role="tooltip">
              <strong>{it.label}</strong>
              {it.tooltip.map((t) => (
                <span key={t}>{t}</span>
              ))}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

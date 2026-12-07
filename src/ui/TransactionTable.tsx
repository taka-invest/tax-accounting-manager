import { useMemo, useState } from 'react';
import { EXCLUSION_LABELS, type ClassifiedTransaction, type Override } from '../domain/types';
import { yen } from './format';

type Filter = 'all' | 'included' | 'excluded' | 'flagged';
const FILTER_LABEL: Record<Filter, string> = {
  all: 'すべて',
  included: '分析対象',
  excluded: '除外',
  flagged: '要確認',
};

export function TransactionTable({
  rows,
  initialFilter = 'all',
  onOverride,
}: {
  rows: ClassifiedTransaction[];
  initialFilter?: Filter;
  onOverride: (id: string, patch: Override | null) => void;
}) {
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === 'included' && !r.included) return false;
      if (filter === 'excluded' && r.included) return false;
      if (filter === 'flagged' && r.flags.length === 0) return false;
      if (!needle) return true;
      return `${r.description} ${r.analysisMajor} ${r.analysisMinor} ${r.institution} ${r.memo}`
        .toLowerCase()
        .includes(needle);
    });
  }, [rows, filter, q]);

  return (
    <section>
      <div className="filters">
        <div className="segmented" role="group" aria-label="表示する明細">
          {(Object.keys(FILTER_LABEL) as Filter[]).map((f) => (
            <button key={f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>
              {FILTER_LABEL[f]}
              <small>{countOf(rows, f)}</small>
            </button>
          ))}
        </div>
        <input
          type="search"
          placeholder="内容・項目・カードで絞り込み"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div className="table-wrap">
        <table className="table tx">
          <thead>
            <tr>
              <th>日付</th>
              <th>内容</th>
              <th>項目</th>
              <th className="num">金額</th>
              <th className="num">自己負担</th>
              <th className="num">分析額</th>
              <th>状態</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className={r.included ? '' : 'is-excluded'}>
                <td className="nowrap">{r.date.slice(5).replace('-', '/')}</td>
                <td className="desc">
                  {r.description}
                  <small className="sub">{r.institution}</small>
                  {r.flags.map((f) => (
                    <span key={f.kind} className="flag">
                      ⚠ {f.message}
                    </span>
                  ))}
                </td>
                <td>
                  {r.analysisMajor}
                  <small className="sub">{r.analysisMinor}</small>
                </td>
                <td className="num">{yen(r.amount)}</td>
                <td className="num">
                  {r.included && r.amount < 0 ? (
                    <select
                      value={String(r.share)}
                      aria-label="自己負担割合"
                      onChange={(e) => onOverride(r.id, { share: Number(e.target.value) })}
                    >
                      {shareOptions(r.share).map((s) => (
                        <option key={s} value={String(s)}>
                          {Math.round(s * 100)}%
                        </option>
                      ))}
                    </select>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="num">{r.included ? yen(r.cost) : '—'}</td>
                <td>
                  {r.included ? (
                    <button className="link" onClick={() => onOverride(r.id, { exclude: true })}>
                      除外する
                    </button>
                  ) : (
                    <>
                      <span className="badge">{EXCLUSION_LABELS[r.exclusionReason!]}</span>
                      {canRestore(r) && (
                        <button
                          className="link"
                          onClick={() =>
                            onOverride(
                              r.id,
                              r.exclusionReason === 'manual' ? { exclude: false } : { forceInclude: true },
                            )
                          }
                        >
                          対象に戻す
                        </button>
                      )}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="empty">該当する明細はありません</p>}
      </div>
    </section>
  );
}

function countOf(rows: ClassifiedTransaction[], f: Filter): number {
  if (f === 'included') return rows.filter((r) => r.included).length;
  if (f === 'excluded') return rows.filter((r) => !r.included).length;
  if (f === 'flagged') return rows.filter((r) => r.flags.length > 0).length;
  return rows.length;
}

function canRestore(r: ClassifiedTransaction): boolean {
  return !['not-calc-target', 'transfer', 'income'].includes(r.exclusionReason ?? '');
}

function shareOptions(current: number): number[] {
  const base = [1, 0.75, 2 / 3, 0.5, 1 / 3, 0.25, 0];
  return base.some((b) => Math.abs(b - current) < 1e-9) ? base : [current, ...base];
}

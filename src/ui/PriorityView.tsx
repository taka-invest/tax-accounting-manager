import { COST_TYPE_LABEL, EASE_LABEL, EASE_WEIGHT, type Ease, type PriorityItem } from '../domain/priority';
import { pct, yen } from './format';

export function PriorityView({
  items,
  onEase,
}: {
  items: PriorityItem[];
  onEase: (key: string, ease: Ease) => void;
}) {
  const maxScore = Math.max(1, ...items.map((i) => i.score));
  return (
    <section>
      <p className="note">
        優先度 = 月平均支出 × 見直しやすさの重み（高 {EASE_WEIGHT.high} / 中 {EASE_WEIGHT.mid} / 低{' '}
        {EASE_WEIGHT.low}）。重みは並べ替えのための目安で、「削れる金額」ではありません。各行で変更できます。
      </p>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>順位</th>
              <th>項目</th>
              <th>種類</th>
              <th className="num">月平均</th>
              <th className="num">構成比</th>
              <th>見直しやすさ</th>
              <th>優先度</th>
            </tr>
          </thead>
          <tbody>
            {items.map((p, i) => (
              <tr key={p.key}>
                <td className="num">{i + 1}</td>
                <td>
                  {p.major}
                  <small className="sub"> / {p.minor}</small>
                </td>
                <td>{COST_TYPE_LABEL[p.costType]}</td>
                <td className="num">{yen(p.monthlyAverage)}</td>
                <td className="num">{pct(p.share)}</td>
                <td>
                  <select
                    value={p.ease}
                    aria-label={`${p.major} ${p.minor} の見直しやすさ`}
                    onChange={(e) => onEase(p.key, e.target.value as Ease)}
                  >
                    {(Object.keys(EASE_LABEL) as Ease[]).map((k) => (
                      <option key={k} value={k}>
                        {EASE_LABEL[k]}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="score-cell">
                  <span className="inline-bar" style={{ width: `${(p.score / maxScore) * 100}%` }} />
                  <span className="num">{p.score.toLocaleString('ja-JP')}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

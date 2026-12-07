import { useEffect, useMemo, useState } from 'react';
import { byMajor, byMerchant, monthlyByMajor, periodOf, summarize } from './domain/aggregate';
import { classify } from './domain/classify';
import { mergeTransactions, parseMfCsv } from './domain/parseMfCsv';
import { rankPriorities, type Ease } from './domain/priority';
import { EXCLUSION_LABELS, type Override, type Transaction } from './domain/types';
import { readFileText } from './infra/decodeFile';
import { clearSettings, loadSettings, saveSettings, type Settings } from './infra/storage';
import { BarList } from './ui/BarList';
import { monthLabel, pct, yen } from './ui/format';
import { MonthlyChart } from './ui/MonthlyChart';
import { PriorityView } from './ui/PriorityView';
import { TransactionTable } from './ui/TransactionTable';

type Tab = 'overview' | 'priority' | 'review' | 'transactions';
const TABS: Record<Tab, string> = {
  overview: '概要',
  priority: '見直し優先度',
  review: '要確認',
  transactions: '明細・補正',
};

export default function App({ onSignOut }: { onSignOut?: (() => void) | null }) {
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [files, setFiles] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [tab, setTab] = useState<Tab>('overview');

  useEffect(() => saveSettings(settings), [settings]);

  const rows = useMemo(() => classify(txs, settings.overrides), [txs, settings.overrides]);
  const summary = useMemo(() => summarize(rows), [rows]);
  const period = useMemo(() => periodOf(rows), [rows]);
  const majors = useMemo(() => byMajor(rows), [rows]);
  const merchants = useMemo(() => byMerchant(rows).slice(0, 10), [rows]);
  const monthly = useMemo(() => monthlyByMajor(rows), [rows]);
  const priorities = useMemo(() => rankPriorities(rows, settings.ease), [rows, settings.ease]);
  const flagged = rows.filter((r) => r.flags.length > 0).length;

  async function onFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    setError(null);
    try {
      const parsed: Transaction[][] = [];
      for (const f of Array.from(list)) parsed.push(parseMfCsv(await readFileText(f)));
      setTxs((prev) => mergeTransactions(prev, ...parsed));
      setFiles((prev) => [...prev, ...Array.from(list).map((f) => f.name)]);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function onOverride(id: string, patch: Override | null) {
    setSettings((s) => {
      const next = { ...s.overrides };
      const merged = { ...(next[id] ?? {}), ...(patch ?? {}) };
      if (patch === null || Object.values(merged).every((v) => v === undefined || v === false || v === 1)) {
        delete next[id];
      } else {
        next[id] = merged;
      }
      return { ...s, overrides: next };
    });
  }

  function onEase(key: string, ease: Ease) {
    setSettings((s) => ({ ...s, ease: { ...s.ease, [key]: ease } }));
  }

  return (
    <div className="viz-root app">
      <header className="app-header">
        <div>
          <h1>支出見直しダッシュボード</h1>
          <p className="sub">Tax &amp; Accounting Manager · マネーフォワード ME の CSV を分析</p>
        </div>
        <div className="header-actions">
          <label className="upload">
            <input type="file" accept=".csv,text/csv" multiple onChange={(e) => onFiles(e.target.files)} />
            CSV を読み込む
          </label>
          {onSignOut && (
            <button className="link" onClick={onSignOut}>
              ログアウト
            </button>
          )}
        </div>
      </header>

      {error && (
        <p className="alert" role="alert">
          ⚠ 読み込めませんでした：{error}
        </p>
      )}

      {txs.length === 0 ? (
        <Empty />
      ) : (
        <>
          <div className="meta">
            <span>
              期間 {period && `${period.from.replaceAll('-', '/')} 〜 ${period.to.replaceAll('-', '/')}`}（
              {summary.monthCount}か月）
            </span>
            <span>
              {txs.length}件 · {files.length}ファイル
            </span>
            <button
              className="link"
              onClick={() => {
                setTxs([]);
                setFiles([]);
              }}
            >
              明細をクリア
            </button>
          </div>

          <nav className="tabs" role="tablist">
            {(Object.keys(TABS) as Tab[]).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
                {TABS[t]}
                {t === 'review' && flagged > 0 && <span className="count">{flagged}</span>}
              </button>
            ))}
          </nav>

          {tab === 'overview' && (
            <>
              <div className="tiles">
                <Tile label="生活費（月平均）" value={yen(summary.monthlyAverage)} note="補正後・自己負担分のみ" />
                <Tile label="生活費（期間合計）" value={yen(summary.totalCost)} />
                <Tile label="立替の回収見込み" value={yen(summary.reimbursable)} note="自己負担割合の設定から計算" />
                <Tile label="収入（ME の収入項目）" value={yen(summary.income)} />
              </div>

              <div className="grid-2">
                <section className="card">
                  <h2>項目別の生活費</h2>
                  <BarList
                    ariaLabel="大項目別の生活費"
                    items={majors.map((m) => ({
                      key: m.major,
                      label: m.major,
                      value: m.total,
                      tooltip: [
                        `月平均 ${yen(m.monthlyAverage)}`,
                        `構成比 ${pct(m.total / (summary.totalCost || 1))}`,
                        `${m.count}件`,
                      ],
                    }))}
                  />
                </section>
                <section className="card">
                  <h2>支払先 上位10</h2>
                  <BarList
                    ariaLabel="支払先別の生活費"
                    items={merchants.map((m) => ({
                      key: m.merchant,
                      label: m.merchant,
                      sublabel: m.major,
                      value: m.total,
                      tooltip: [`${m.count}件`, `${m.monthsSeen}か月に出現`, `例: ${m.sample}`],
                    }))}
                  />
                </section>
              </div>

              <section className="card">
                <h2>月別の推移</h2>
                {monthly.months.length >= 2 ? (
                  <MonthlyChart {...monthly} />
                ) : (
                  <p className="note">
                    推移は2か月以上のデータで表示します。期間の違う CSV を追加で読み込むと、重複は自動で除いて合算します。
                  </p>
                )}
              </section>

              <section className="card">
                <h2>分析から除外した金額</h2>
                <table className="table compact">
                  <tbody>
                    {summary.excluded.map((e) => (
                      <tr key={e.reason}>
                        <td>{EXCLUSION_LABELS[e.reason]}</td>
                        <td className="num">{e.count}件</td>
                        <td className="num">{yen(e.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="note">除外の内容は「明細・補正」タブで確認でき、取引ごとに対象へ戻せます。</p>
              </section>
            </>
          )}

          {tab === 'priority' && <PriorityView items={priorities} onEase={onEase} />}

          {tab === 'review' && (
            <TransactionTable key="review" rows={rows} initialFilter="flagged" onOverride={onOverride} />
          )}

          {tab === 'transactions' && <TransactionTable key="tx" rows={rows} onOverride={onOverride} />}

          <footer className="footer">
            <p>
              明細データはこのブラウザのメモリ上だけで処理し、保存・送信しません。補正設定（取引ID・自己負担割合・除外）のみブラウザに保存します。
            </p>
            <button
              className="link"
              onClick={() => {
                if (confirm('補正設定（自己負担割合・除外・見直しやすさ）をすべて消去しますか？')) {
                  clearSettings();
                  setSettings(loadSettings());
                }
              }}
            >
              補正設定をリセット
            </button>
            {period && <span className="sub">対象: {period.months.map(monthLabel).join('、')}</span>}
          </footer>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="tile">
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}</span>
      {note && <span className="tile-note">{note}</span>}
    </div>
  );
}

function Empty() {
  return (
    <section className="card empty-state">
      <h2>はじめに</h2>
      <ol>
        <li>マネーフォワード ME（Web版）の「家計簿」で期間を指定し、ページ下部の「ダウンロード」から CSV を出力します。</li>
        <li>右上の「CSV を読み込む」から選びます。複数月のファイルをまとめて選べます。</li>
      </ol>
      <p className="note">明細はこのブラウザ内だけで処理し、外部には送信しません。</p>
    </section>
  );
}

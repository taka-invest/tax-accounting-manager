# Tax & Accounting Manager

個人用の税務・会計・支出管理アプリ。

公開URL：https://tax-accounting-manager.web.app （許可したアカウントのみ利用可）

将来は TAKA OS（統合プラットフォーム）に組み込む前提で、当面は独立したアプリとして開発する。

## MVP：支出見直しダッシュボード

マネーフォワード ME（Web版）の「収入・支出詳細」CSV を読み込み、補正したうえで、見直す優先順位を可視化する。

- **取り込み**：Shift_JIS の CSV に対応。複数ファイルを ID で重複排除して統合する。
- **補正**（`src/domain/classify.ts` の `DEFAULT_RULES`）
  - ME の計算対象外・振替・収入・カード引き落としは除外する。
  - 投資資金（メモ・内容に「株式」「証券」など）と、100万円以上の単発支出は、生活費の分析から外す。
  - Amazon・楽天市場の購入履歴とカード請求の二重計上は、カード側を除外する。
  - ATM 引き出し・電子マネーへのチャージは「使途不明」として残す。
  - 取引ごとに自己負担割合（立替）と、手動除外・復帰を設定できる。
- **可視化**：項目別、支払先上位、月別推移、見直し優先度（月平均 × 見直しやすさの重み）、要確認リスト。

## データの扱い

- 明細はブラウザのメモリ上だけで処理する。保存も外部送信もしない。
- ブラウザ（localStorage）に保存するのは補正設定（取引ID・割合・除外・重み）だけ。
- 実データの CSV はリポジトリに入れない（`.gitignore` で `*.csv` と `local/` を除外）。テストは架空データで行う。

## 構成

```
src/
  domain/   業務ロジック（純粋な TypeScript。UI・Firebase・ファイルに依存しない）
    parseMfCsv.ts  CSV → Transaction
    classify.ts    補正ルール・二重計上検出・自己負担割合
    aggregate.ts   集計
    priority.ts    見直し優先度
  infra/    ファイル読み込み・ブラウザ保存（将来 Firestore 等に差し替える層）
  ui/       React コンポーネント
```

金額は円の整数で扱う。端数処理（自己負担割合の掛け算は四捨五入）は `applyShare` に集約している。

## 開発

```bash
npm install
npm run dev      # 開発サーバー
npm test         # 単体テスト
npm run build    # 型チェック + ビルド
```

## 認証と公開

- Google ログイン（Firebase Authentication）。許可リストにあるアカウントだけが使える。
- 許可リストはメールアドレスの SHA-256 で持つ。公開される JS にアドレスを平文で残さないため。
- 本番ビルドで設定が欠けていると、アプリは開かない。`npm run dev` では設定がなければ認証なしで動く。
- 認証は `src/auth/` に閉じ込めている。将来 TAKA OS の共通認証に置き換える場合は `AuthGate` を差し替える。
- 現状は明細をサーバーに保存しないので、ログインは入口のチェック。Firestore を使い始めるときは、Security Rules で本人の UID 以外を拒否すること。

### 自動デプロイ（GitHub Actions）

`.github/workflows/ci-deploy.yml`：プルリクエストと `main` への push で、テストとビルドを実行する。

- `main` への push：本番（live）にデプロイする。
- プルリクエスト：確認用のプレビュー URL を発行する（7日で失効）。
- 下の設定が揃うまでは、デプロイの工程は自動で飛ばされる。

GitHub リポジトリの Settings > Secrets and variables > Actions に登録するもの：

| 種類 | 名前 | 値 |
|---|---|---|
| Variables | `VITE_FIREBASE_API_KEY` / `VITE_FIREBASE_AUTH_DOMAIN` / `VITE_FIREBASE_PROJECT_ID` / `VITE_FIREBASE_APP_ID` | Firebase のウェブアプリの設定値 |
| Variables | `VITE_ALLOWED_EMAIL_HASHES` | 許可するメールアドレスの SHA-256。作り方は下記 |
| Secrets | `FIREBASE_SERVICE_ACCOUNT` | デプロイ用サービスアカウントの JSON 鍵（秘密情報） |

メールアドレスのハッシュの作り方（ブラウザの開発者ツールのコンソールで実行）：

```js
crypto.subtle.digest('SHA-256', new TextEncoder().encode('you@example.com'.toLowerCase()))
  .then(b => console.log([...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')))
```

## 今後

- 補正ルールの画面編集。
- 確定申告データを使った可処分所得のシミュレーション。

import { useEffect, useState, type ReactNode } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { getFirebase, readFirebaseConfig } from '../infra/firebase';
import { isAllowed, parseAllowlist } from './allowlist';

/**
 * 認証の入口。将来 TAKA OS の共通認証に置き換えるときは、このコンポーネントを差し替える。
 *
 * - Firebase の設定がない開発環境（npm run dev）では、認証なしで動かす。
 * - 本番ビルドで設定がなければ、アプリを開かない（設定漏れで誰でも使える状態を防ぐ）。
 */
type State =
  | { kind: 'loading' }
  | { kind: 'signed-out' }
  | { kind: 'denied'; user: User }
  | { kind: 'allowed'; user: User }
  | { kind: 'dev-no-auth' }
  | { kind: 'misconfigured' };

const env = import.meta.env as unknown as Record<string, string | undefined>;
const config = readFirebaseConfig(env);
const allowlist = parseAllowlist(env.VITE_ALLOWED_EMAIL_HASHES);

export function AuthGate({ children }: { children: (signOut: (() => void) | null) => ReactNode }) {
  const [state, setState] = useState<State>(() => {
    if (config && allowlist.length > 0) return { kind: 'loading' };
    return import.meta.env.DEV ? { kind: 'dev-no-auth' } : { kind: 'misconfigured' };
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!config || allowlist.length === 0) return;
    const { auth } = getFirebase(config);
    return onAuthStateChanged(auth, async (user) => {
      if (!user) return setState({ kind: 'signed-out' });
      setState((await isAllowed(user, allowlist)) ? { kind: 'allowed', user } : { kind: 'denied', user });
    });
  }, []);

  async function signIn() {
    if (!config) return;
    setError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(getFirebase(config).auth, provider);
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setError('ログインできませんでした。もう一度お試しください。');
      }
    }
  }

  const doSignOut = () => {
    if (config) void signOut(getFirebase(config).auth);
  };

  switch (state.kind) {
    case 'dev-no-auth':
      return (
        <>
          <p className="dev-banner">開発モード：Firebase 未設定のため、ログインなしで動いています</p>
          {children(null)}
        </>
      );
    case 'allowed':
      return <>{children(doSignOut)}</>;
    case 'loading':
      return <Screen title="確認しています…" />;
    case 'misconfigured':
      return <Screen title="設定エラー" body="認証の設定が見つからないため、アプリを開けません。管理者に連絡してください。" />;
    case 'denied':
      return (
        <Screen
          title="このアカウントでは利用できません"
          body="利用を許可されたアカウントでログインし直してください。"
          action={<button className="primary" onClick={doSignOut}>別のアカウントでログイン</button>}
        />
      );
    case 'signed-out':
      return (
        <Screen
          title="支出見直しダッシュボード"
          body="利用するには Google アカウントでログインしてください。"
          action={<button className="primary" onClick={signIn}>Google でログイン</button>}
          error={error}
        />
      );
  }
}

function Screen({ title, body, action, error }: { title: string; body?: string; action?: ReactNode; error?: string | null }) {
  return (
    <div className="viz-root app">
      <section className="card auth-screen">
        <h1>{title}</h1>
        {body && <p>{body}</p>}
        {action}
        {error && <p className="alert" role="alert">{error}</p>}
      </section>
    </div>
  );
}

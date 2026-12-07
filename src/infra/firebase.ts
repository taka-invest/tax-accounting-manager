/**
 * Firebase の初期化。設定値はビルド時の環境変数（VITE_FIREBASE_*）から読む。
 * Firebase 固有の処理はこのファイルと src/auth/ に閉じ込め、業務ロジック（src/domain）からは参照しない。
 */
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

export function readFirebaseConfig(env: Record<string, string | undefined>): FirebaseConfig | null {
  const c = {
    apiKey: env.VITE_FIREBASE_API_KEY ?? '',
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
    projectId: env.VITE_FIREBASE_PROJECT_ID ?? '',
    appId: env.VITE_FIREBASE_APP_ID ?? '',
  };
  return Object.values(c).every((v) => v.trim() !== '') ? c : null;
}

let cached: { app: FirebaseApp; auth: Auth } | null = null;

export function getFirebase(config: FirebaseConfig): { app: FirebaseApp; auth: Auth } {
  if (!cached) {
    const app = initializeApp(config);
    cached = { app, auth: getAuth(app) };
  }
  return cached;
}

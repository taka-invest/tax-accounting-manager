/**
 * 利用を許可するアカウントの判定。
 *
 * 公開される JavaScript にメールアドレスを平文で残さないため、
 * 許可リストは「小文字化したメールアドレスの SHA-256（16進）」で持つ。
 *
 * これは画面側の入口チェック。データを Firestore に保存するようになったら、
 * Security Rules でも同じ条件（UID 指定）を必ず課すこと。画面側だけでは防御にならない。
 */
export function parseAllowlist(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[0-9a-f]{64}$/.test(s));
}

export async function emailHash(email: string): Promise<string> {
  const data = new TextEncoder().encode(email.trim().toLowerCase());
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function isAllowed(
  user: { email: string | null; emailVerified: boolean } | null,
  allowlist: string[],
): Promise<boolean> {
  if (!user?.email || !user.emailVerified) return false;
  if (allowlist.length === 0) return false; // 未設定なら誰も通さない
  return allowlist.includes(await emailHash(user.email));
}

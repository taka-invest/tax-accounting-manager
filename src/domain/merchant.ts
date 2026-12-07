/**
 * 明細の「内容」から店舗・サービスの名寄せキーを作る。
 * 例: "OPENAI *CHATGPT SUBSCR 4158799686" と "OPENAI *CHAT" → "OPENAI"
 * 経験則なので、完全な名寄せは保証しない。
 */
export function normalizeText(s: string): string {
  return s.normalize('NFKC').toUpperCase().replace(/\s+/g, ' ').trim();
}

const PREFIXES = [/^VISA国内利用 VS /, /^VISA海外利用 VS /, /^楽天ペイ /];

export function merchantKey(description: string): string {
  let s = normalizeText(description);
  for (const p of PREFIXES) s = s.replace(p, '');
  s = s.replace(/\d{3,}/g, '').trim();
  const first = s.split(/[ *＊(（【]/).find((w) => w.length > 0) ?? s;
  return first || s;
}

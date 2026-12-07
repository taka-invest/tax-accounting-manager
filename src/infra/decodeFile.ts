/**
 * ファイルのバイト列を文字列にする。
 * ME の CSV は Shift_JIS（CP932）。UTF-8 として正しく読めればそれを優先する。
 */
export function decodeBytes(buf: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('shift_jis').decode(buf);
  }
}

export async function readFileText(file: File): Promise<string> {
  return decodeBytes(await file.arrayBuffer());
}

import { describe, expect, it } from 'vitest';
import { emailHash, isAllowed, parseAllowlist } from './allowlist';

describe('allowlist', () => {
  it('SHA-256 は既知の値と一致する', async () => {
    // echo -n "owner@example.com" | sha256sum
    expect(await emailHash(' Owner@Example.com ')).toBe(
      'c8cd3c6427301eaf6665bccacd65ddb614527acc843a15463e3faba57124c351',
    );
  });

  it('16進64桁以外は捨てる', () => {
    expect(parseAllowlist('owner@example.com, ' + 'A'.repeat(64) + ',')).toEqual(['a'.repeat(64)]);
  });

  it('許可リストにあり、メール確認済みなら通す（大文字小文字は区別しない）', async () => {
    const list = [await emailHash('owner@example.com')];
    expect(await isAllowed({ email: 'OWNER@example.com', emailVerified: true }, list)).toBe(true);
  });

  it('リストにない・未確認・未ログイン・リスト空は通さない', async () => {
    const list = [await emailHash('owner@example.com')];
    expect(await isAllowed({ email: 'other@example.com', emailVerified: true }, list)).toBe(false);
    expect(await isAllowed({ email: 'owner@example.com', emailVerified: false }, list)).toBe(false);
    expect(await isAllowed(null, list)).toBe(false);
    expect(await isAllowed({ email: 'owner@example.com', emailVerified: true }, [])).toBe(false);
  });
});

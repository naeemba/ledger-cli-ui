import { randomBytes } from 'crypto';
import { describe, expect, it, vi } from 'vitest';
import { encryptFile, isCiphertext } from './fileCrypto';
import { decryptFromDownload, encryptForUpload } from './journalCipher';
import { LockedError } from './sessionKeys';

const keyOf = (dek?: Buffer) => async () => dek;

describe('journalCipher', () => {
  it('encryptForUpload encrypts when the session holds a DEK', () => {
    const out = encryptForUpload(
      randomBytes(32),
      'main.ledger',
      Buffer.from('plain')
    );
    expect(isCiphertext(out)).toBe(true);
  });

  it('encryptForUpload passes through plaintext when no DEK (not enabled)', () => {
    const pt = Buffer.from('plain');
    expect(encryptForUpload(undefined, 'main.ledger', pt).equals(pt)).toBe(
      true
    );
  });

  it('decryptFromDownload decrypts ciphertext when the DEK is present', async () => {
    const dek = randomBytes(32);
    const ct = encryptFile(dek, 'main.ledger', Buffer.from('secret'));
    const out = await decryptFromDownload(keyOf(dek), 'main.ledger', ct);
    expect(out.toString()).toBe('secret');
  });

  it('decryptFromDownload passes through plaintext bodies without a key lookup', async () => {
    const pt = Buffer.from('2026/01/01 Payee\n');
    const getDek = vi.fn(keyOf());
    const out = await decryptFromDownload(getDek, 'main.ledger', pt);
    expect(out.equals(pt)).toBe(true);
    expect(getDek).not.toHaveBeenCalled();
  });

  it('decryptFromDownload throws LockedError on ciphertext with no DEK', async () => {
    const ct = encryptFile(
      randomBytes(32),
      'main.ledger',
      Buffer.from('secret')
    );
    await expect(
      decryptFromDownload(keyOf(), 'main.ledger', ct)
    ).rejects.toThrow(LockedError);
  });

  it('encryptForUpload does not re-wrap already-ciphertext bytes', () => {
    const dek = randomBytes(32);
    const plaintext = Buffer.from('2026/01/01 Payee\n');
    const ct = encryptFile(dek, 'main.ledger', plaintext);
    // Passing already-ciphertext through encryptForUpload must return it unchanged
    const out = encryptForUpload(dek, 'main.ledger', ct);
    expect(out.equals(ct)).toBe(true);
  });
});

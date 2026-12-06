import { decryptFile, encryptFile, isCiphertext } from './fileCrypto';
import { LockedError } from './sessionKeys';

/**
 * Encrypt a journal file for upload with `dek`, the key the caller read once
 * for the whole upload. No key → upload plaintext unchanged. That is safe only
 * because the upload refuses to run keyless over an encrypted journal (see
 * pushFromLocal). Taking the key rather than looking it up per file means
 * a Lock halfway through an upload cannot send the remaining files in plaintext.
 */
export const encryptForUpload = (
  dek: Buffer | undefined,
  relPath: string,
  plaintext: Buffer
): Buffer => {
  if (isCiphertext(plaintext)) return plaintext; // never double-wrap already-ciphertext
  return dek ? encryptFile(dek, relPath, plaintext) : plaintext;
};

/**
 * Decrypt a downloaded journal file IFF it carries the LEJ1 envelope. Plaintext
 * bodies (legacy / mid-migration) pass through untouched. Ciphertext with no
 * session DEK is a locked read → LockedError. `getDek` is only called for
 * ciphertext, so a plaintext journal never looks up the session.
 */
export const decryptFromDownload = async (
  getDek: () => Promise<Buffer | undefined>,
  relPath: string,
  body: Buffer
): Promise<Buffer> => {
  if (!isCiphertext(body)) return body;
  const dek = await getDek();
  if (!dek) throw new LockedError();
  return decryptFile(dek, relPath, body);
};

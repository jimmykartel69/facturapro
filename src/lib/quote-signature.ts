import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export const MAX_ATTEMPTS = 5;
export const ACCEPTANCE = 'Je confirme avoir pris connaissance du devis et, le cas échéant, des CGV associées. Je l’accepte sans réserve et déclare être habilité à engager le client. Bon pour accord.';
export function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}
export function createSignatureCredentials() {
  const token = randomBytes(32).toString('hex');
  const code = String(randomInt(0, 100000000)).padStart(8, '0');
  return { token, code, tokenHash: sha256(token), codeHash: sha256(token + ':' + code) };
}
export function validToken(token: string): boolean { return /^[a-f0-9]{64}$/.test(token); }
export function verifyCode(token: string, code: string, hash: string): boolean {
  if (!validToken(token) || !/^\d{8}$/.test(code) || !/^[a-f0-9]{64}$/.test(hash)) return false;
  return timingSafeEqual(Buffer.from(sha256(token + ':' + code), 'hex'), Buffer.from(hash, 'hex'));
}
export function expiryForQuote(validUntil: Date, now = new Date()): Date {
  const day = validUntil.toISOString().slice(0, 10);
  // Paris changes its offset before midday on DST transition dates.
  const part = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', timeZoneName: 'shortOffset' }).formatToParts(new Date(day+'T12:00:00Z')).find(p=>p.type==='timeZoneName')?.value;
  const offset = Number(part?.replace('GMT','') || 0);
  const end = new Date(Date.parse(day+'T23:59:59.999Z') - offset * 3600000);
  return new Date(Math.min(end.getTime(), now.getTime() + 14 * 86400000));
}
export function signatureAvailable(status: string, expiresAt: Date, attempts: number, now = new Date()): boolean {
  return status === 'pending' && expiresAt > now && attempts < MAX_ATTEMPTS;
}

// After signature, the client can retrieve their copies for 30 days.
export function signatureReadable(status: string, expiresAt: Date, attempts: number, signedAt: Date | null, now = new Date()): boolean {
  return status === 'signed' ? !!signedAt && now.getTime() < signedAt.getTime() + 30 * 86400000 : signatureAvailable(status, expiresAt, attempts, now);
}

import crypto from 'crypto';

/** 6-digit numeric code, cryptographically random. */
export function generateVerificationCode(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

/** Only the hash is stored — a database leak does not expose usable codes. */
export function hashCode(code: string): string {
  return crypto.createHash('sha256').update(code).digest('hex');
}

/** Verification codes live 15 minutes. */
export function codeExpiry(minutes = 15): Date {
  return new Date(Date.now() + minutes * 60 * 1000);
}

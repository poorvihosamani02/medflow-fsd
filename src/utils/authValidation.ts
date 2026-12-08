const EMAIL_PATTERN =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

const BCRYPT_HASH_PATTERN = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

export const MIN_PASSWORD_LENGTH = 8;

export function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export function validateEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return 'Email address is required.';
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return 'Email address is required.';
  }
  if (/\s/.test(trimmed)) {
    return 'Enter a valid email address without spaces (e.g. user@example.com).';
  }
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0 || atIndex !== trimmed.lastIndexOf('@')) {
    return 'Enter a valid email address (e.g. user@example.com).';
  }
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (
    local.length > 64 ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..') ||
    domain.length > 255 ||
    domain.includes('..') ||
    !domain.includes('.') ||
    !EMAIL_PATTERN.test(trimmed)
  ) {
    return 'Enter a valid email address (e.g. user@example.com).';
  }
  const tld = domain.split('.').pop() ?? '';
  if (tld.length < 2 || /^\d+$/.test(tld)) {
    return 'Enter a valid email address (e.g. user@example.com).';
  }
  return null;
}

export function validateLoginPassword(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) {
    return 'Password is required.';
  }
  return null;
}

export function validateRegistrationPassword(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw) {
    return 'Password is required.';
  }
  if (raw.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
  }
  return null;
}

export function isBcryptHash(value: string): boolean {
  return BCRYPT_HASH_PATTERN.test(value);
}


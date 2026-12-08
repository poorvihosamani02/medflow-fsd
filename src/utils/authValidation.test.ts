import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import {
  isBcryptHash,
  normalizeEmail,
  validateEmail,
  validateLoginPassword,
  validateRegistrationPassword,
} from './authValidation.ts';
import { hashPasswordSafe } from '../../server/services/userSeedService.ts';
import { signAuthToken, verifyAuthToken } from '../../server/middleware/auth.ts';

test('normalizeEmail trims whitespace and lowercases email consistently', () => {
  assert.equal(normalizeEmail('  User@Example.COM  '), 'user@example.com');
  assert.equal(normalizeEmail(''), '');
});

test('validateEmail accepts valid addresses and rejects malformed formats', () => {
  assert.equal(validateEmail('user@example.com'), null);
  assert.equal(validateEmail('  first.last+tag@hospital.medflow.org  '), null);

  assert.ok(validateEmail(''));
  assert.ok(validateEmail('   '));
  assert.ok(validateEmail('usergmail.com'));
  assert.ok(validateEmail('user@'));
  assert.ok(validateEmail('@gmail.com'));
  assert.ok(validateEmail('user@domain'));
  assert.ok(validateEmail('user@.com'));
  assert.ok(validateEmail('user name@gmail.com'));
  assert.ok(validateEmail('user..name@gmail.com'));
});

test('password validation distinguishes login presence vs 8-char registration rule', () => {
  assert.ok(validateLoginPassword(''));
  assert.ok(validateLoginPassword('   '));
  assert.equal(validateLoginPassword('pass'), null);

  assert.ok(validateRegistrationPassword(''));
  assert.ok(validateRegistrationPassword('1234567'));
  assert.equal(validateRegistrationPassword('12345678'), null);
});

test('hashPasswordSafe hashes plaintext once and never double-hashes an existing bcrypt hash', async () => {
  const hash = await hashPasswordSafe('SecurePass123');
  assert.equal(isBcryptHash(hash), true);
  assert.equal(await bcrypt.compare('SecurePass123', hash), true);

  const secondPass = await hashPasswordSafe(hash);
  assert.equal(secondPass, hash);
});

test('JWT tokens sign with expiry and reject expired tokens', () => {
  const validToken = signAuthToken(
    {
      sub: 'usr-1',
      email: 'user@example.com',
      hospitalId: 'HOSP-701',
      role: 'RECEPTIONIST',
      displayName: 'Main Desk Reception',
    },
    '1h',
  );
  const decoded = verifyAuthToken(validToken);
  assert.equal(decoded.hospitalId, 'HOSP-701');
  assert.equal(decoded.role, 'RECEPTIONIST');
  assert.ok(decoded.jti);
  assert.ok(decoded.exp);

  const expiredToken = signAuthToken(
    {
      sub: 'usr-1',
      email: 'user@example.com',
      hospitalId: 'HOSP-701',
      role: 'RECEPTIONIST',
      displayName: 'Main Desk Reception',
    },
    '-10s',
  );
  assert.throws(() => verifyAuthToken(expiredToken));
});


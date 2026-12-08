import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { connectDatabase, disconnectDatabase } from './config/db.ts';
import { errorHandler } from './middleware/errorHandler.ts';
import { signAuthToken } from './middleware/auth.ts';
import { clearRateLimitState } from './middleware/rateLimit.ts';
import { AuditLogModel, RevokedTokenModel, UserModel } from './models/index.ts';
import { createApiRouter } from './routes/apiRoutes.ts';

let server: http.Server;
let baseUrl = '';

test.before(async () => {
  await connectDatabase();
  clearRateLimitState();

  const app = express();
  app.use(express.json());
  app.use('/api', createApiRouter());
  app.use('/api', errorHandler);

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  await disconnectDatabase();
});

async function apiFetch(
  path: string,
  options: RequestInit = {},
): Promise<{ status: number; data: Record<string, any> }> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> | undefined),
    },
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  return { status: res.status, data };
}

test('rejects empty email and password on login', async () => {
  clearRateLimitState();
  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ hospitalId: 'HOSP-701', role: 'RECEPTIONIST', email: '', password: '' }),
  });
  assert.equal(res.status, 400);
  assert.ok(res.data.errors?.email);
  assert.ok(res.data.errors?.password);
});

test('rejects invalid email formats on login and registration', async () => {
  clearRateLimitState();
  for (const badEmail of ['usergmail.com', 'user@', '@gmail.com']) {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        hospitalId: 'HOSP-701',
        role: 'RECEPTIONIST',
        email: badEmail,
        password: 'Password123',
      }),
    });
    assert.equal(res.status, 400, `Expected 400 for ${badEmail}`);
    assert.ok(res.data.errors?.email);
  }
});

test('returns identical generic error for nonexistent email and incorrect password', async () => {
  clearRateLimitState();
  const nonexistent = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      hospitalId: 'HOSP-701',
      role: 'RECEPTIONIST',
      email: 'nobody@stjude.medflow.org',
      password: 'WrongPassword123',
    }),
  });
  assert.equal(nonexistent.status, 401);
  assert.equal(nonexistent.data.error, 'Invalid email or password.');

  const wrongPassword = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      hospitalId: 'HOSP-701',
      role: 'RECEPTIONIST',
      email: 'reception@stjude.medflow.org',
      password: 'WrongPassword123',
    }),
  });
  assert.equal(wrongPassword.status, 401);
  assert.equal(wrongPassword.data.error, 'Invalid email or password.');
});

test('normalizes email on login, issues JWT, enforces RBAC/hospital/department isolation, and invalidates on logout', async () => {
  clearRateLimitState();

  // 1. Valid receptionist login with mixed case + whitespace email
  const loginRes = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      hospitalId: 'HOSP-701',
      role: 'RECEPTIONIST',
      email: '  Reception@StJude.MedFlow.ORG  ',
      password: 'staff123',
    }),
  });
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.data.session?.email, 'reception@stjude.medflow.org');
  assert.equal(loginRes.data.session?.passwordHash, undefined);
  const receptionToken: string = loginRes.data.session.token;
  assert.ok(receptionToken);

  // 2. Missing JWT -> 401
  const missingJwt = await apiFetch('/api/state');
  assert.equal(missingJwt.status, 401);

  // 3. Invalid JWT -> 401
  const invalidJwt = await apiFetch('/api/state', {
    headers: { Authorization: 'Bearer invalid.jwt.token' },
  });
  assert.equal(invalidJwt.status, 401);

  // 4. Expired JWT -> 401
  const expiredToken = signAuthToken(
    {
      sub: 'usr-hosp-701-reception',
      email: 'reception@stjude.medflow.org',
      hospitalId: 'HOSP-701',
      role: 'RECEPTIONIST',
      displayName: 'Main Desk Reception',
    },
    '-10s',
  );
  const expiredJwt = await apiFetch('/api/state', {
    headers: { Authorization: `Bearer ${expiredToken}` },
  });
  assert.equal(expiredJwt.status, 401);

  // 5. Cross-hospital access attempt -> 403
  const crossHospital = await apiFetch('/api/state', {
    headers: {
      Authorization: `Bearer ${receptionToken}`,
      'x-hospital-id': 'HOSP-402',
    },
  });
  assert.equal(crossHospital.status, 403);

  // 6. Unauthorized role (RECEPTIONIST calling ADMIN endpoints) -> 403
  const adminAuditAttempt = await apiFetch('/api/audit-logs', {
    headers: { Authorization: `Bearer ${receptionToken}` },
  });
  assert.equal(adminAuditAttempt.status, 403);

  const adminDeptCreateAttempt = await apiFetch('/api/departments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${receptionToken}` },
    body: JSON.stringify({ code: 'TEST', name: 'Test Dept' }),
  });
  assert.equal(adminDeptCreateAttempt.status, 403);

  // 7. Physician login & department isolation (Cardiology physician cannot query ORTH)
  const docLogin = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      hospitalId: 'HOSP-701',
      role: 'PHYSICIAN',
      email: 'elena.chen@stjude.medflow.org',
      password: 'staff123',
    }),
  });
  assert.equal(docLogin.status, 200);
  const docToken: string = docLogin.data.session.token;

  const cardPatients = await apiFetch('/api/patients?departmentCode=CARD', {
    headers: { Authorization: `Bearer ${docToken}` },
  });
  assert.equal(cardPatients.status, 200);

  const orthPatientsAttempt = await apiFetch('/api/patients?departmentCode=ORTH', {
    headers: { Authorization: `Bearer ${docToken}` },
  });
  assert.equal(orthPatientsAttempt.status, 403);

  // 8. Logout invalidates the JWT so subsequent requests using it are rejected (401)
  const logoutRes = await apiFetch('/api/auth/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${receptionToken}` },
  });
  assert.equal(logoutRes.status, 200);

  const afterLogout = await apiFetch('/api/state', {
    headers: { Authorization: `Bearer ${receptionToken}` },
  });
  assert.equal(afterLogout.status, 401);

  // Clean up test revocation entries created for receptionToken & docToken
  await RevokedTokenModel.deleteMany({});
});

test('registration enforces 8-char password, hashes with bcrypt, and cleans up test user', async () => {
  clearRateLimitState();

  const shortPw = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      hospitalId: 'HOSP-701',
      role: 'RECEPTIONIST',
      fullName: 'Temp Receptionist',
      email: 'temp.reception@stjude.medflow.org',
      password: 'short',
    }),
  });
  assert.equal(shortPw.status, 400);
  assert.ok(shortPw.data.errors?.password);

  const validReg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      hospitalId: 'HOSP-701',
      role: 'RECEPTIONIST',
      fullName: 'Temp Receptionist',
      email: '  Temp.Reception@StJude.MedFlow.ORG  ',
      password: 'StrongPassword123',
    }),
  });
  assert.equal(validReg.status, 201);
  assert.equal(validReg.data.session?.email, 'temp.reception@stjude.medflow.org');
  assert.equal(validReg.data.session?.passwordHash, undefined);
  assert.ok(validReg.data.session?.token);

  const savedUser = await UserModel.findOne({ email: 'temp.reception@stjude.medflow.org' })
    .select('+passwordHash')
    .lean();
  assert.ok(savedUser);
  assert.notEqual(savedUser.passwordHash, 'StrongPassword123');
  assert.ok(savedUser.passwordHash.startsWith('$2'));

  // Cleanup test user and its audit log entry so medflow_updated remains clean
  await UserModel.deleteOne({ email: 'temp.reception@stjude.medflow.org' });
  await AuditLogModel.deleteMany({
    hospitalId: 'HOSP-701',
    action: 'Registered Staff Account',
    target: 'Temp Receptionist (RECEPTIONIST)',
  });
});

test('rate limits excessive repeated login attempts with 429', async () => {
  clearRateLimitState();
  let lastStatus = 0;
  for (let i = 0; i < 21; i++) {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        hospitalId: 'HOSP-701',
        role: 'RECEPTIONIST',
        email: 'nobody@stjude.medflow.org',
        password: 'WrongPassword123',
      }),
    });
    lastStatus = res.status;
  }
  assert.equal(lastStatus, 429);
  clearRateLimitState();
});


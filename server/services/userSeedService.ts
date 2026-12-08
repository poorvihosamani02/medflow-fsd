import bcrypt from 'bcryptjs';
import { UserModel } from '../models/User.ts';
import { getDoctorRoleLabel } from '../../src/utils/queueLogic.ts';
import { isBcryptHash, normalizeEmail } from '../../src/utils/authValidation.ts';
import type { DoctorProfile, HospitalTenant } from '../../src/types/medflow.ts';

const HOSPITAL_DOMAIN_MAP: Record<string, string> = {
  'HOSP-701': 'stjude.medflow.org',
  'HOSP-402': 'northgate.medflow.org',
};

export function getHospitalEmailDomain(hospitalId: string): string {
  const norm = hospitalId.trim().toUpperCase();
  return HOSPITAL_DOMAIN_MAP[norm] ?? `${norm.toLowerCase()}.medflow.org`;
}

export function buildDoctorEmail(doctorName: string, hospitalId: string): string {
  const clean = doctorName
    .trim()
    .replace(/^dr\.?\s+/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim()
    .replace(/\s+/g, '.');
  const local = clean || 'physician';
  return normalizeEmail(`${local}@${getHospitalEmailDomain(hospitalId)}`);
}

export async function hashPasswordSafe(passwordOrHash: string): Promise<string> {
  if (isBcryptHash(passwordOrHash)) {
    return passwordOrHash;
  }
  return bcrypt.hash(passwordOrHash, 10);
}

export interface SeedUserSpec {
  id: string;
  email: string;
  plaintextPassword: string;
  role: 'RECEPTIONIST' | 'PHYSICIAN' | 'ADMIN';
  hospitalId: string;
  displayName: string;
  subtitle: string;
  departmentCode?: string;
  doctorId?: string;
  doctorRoleType?: 'CONSULTING' | 'WORKING';
}

export function buildSeedUsersForTenant(tenant: HospitalTenant): SeedUserSpec[] {
  const hospitalId = tenant.id.trim().toUpperCase();
  const domain = getHospitalEmailDomain(hospitalId);

  const users: SeedUserSpec[] = [
    {
      id: `usr-${hospitalId.toLowerCase()}-admin`,
      email: `admin@${domain}`,
      plaintextPassword: tenant.adminPasscode,
      role: 'ADMIN',
      hospitalId,
      displayName: 'Dr. Arthur Vance',
      subtitle: 'Chief Hospital Administrator',
    },
    {
      id: `usr-${hospitalId.toLowerCase()}-reception`,
      email: `reception@${domain}`,
      plaintextPassword: tenant.staffPasscode,
      role: 'RECEPTIONIST',
      hospitalId,
      displayName:
        hospitalId === 'HOSP-402' ? 'Northgate Desk Reception' : 'Main Desk Reception',
      subtitle: 'Dual-Queue Intake Desk',
    },
  ];

  const seenEmails = new Set(users.map((u) => u.email));
  for (const doc of tenant.doctors as DoctorProfile[]) {
    let email = buildDoctorEmail(doc.name, hospitalId);
    if (seenEmails.has(email)) {
      email = normalizeEmail(`${doc.id}@${domain}`);
    }
    seenEmails.add(email);

    users.push({
      id: `usr-${hospitalId.toLowerCase()}-${doc.id}`,
      email,
      plaintextPassword: tenant.staffPasscode,
      role: 'PHYSICIAN',
      hospitalId,
      displayName: `${doc.name}, ${doc.credentials}`,
      subtitle: `${getDoctorRoleLabel(doc.roleType)} · ${doc.departmentCode}`,
      departmentCode: doc.departmentCode.toUpperCase(),
      doctorId: doc.id,
      doctorRoleType: doc.roleType,
    });
  }

  return users;
}

export async function seedUsersForTenantInDb(
  tenant: HospitalTenant,
  forceOverwrite = false,
): Promise<{ total: number; upserted: number }> {
  const specs = buildSeedUsersForTenant(tenant);
  const opKey = forceOverwrite ? '$set' : '$setOnInsert';

  const ops = await Promise.all(
    specs.map(async (spec) => {
      const passwordHash = await hashPasswordSafe(spec.plaintextPassword);
      return {
        updateOne: {
          filter: { email: spec.email },
          update: {
            [opKey]: {
              id: spec.id,
              email: spec.email,
              passwordHash,
              role: spec.role,
              hospitalId: spec.hospitalId,
              displayName: spec.displayName,
              subtitle: spec.subtitle,
              ...(spec.departmentCode ? { departmentCode: spec.departmentCode } : {}),
              ...(spec.doctorId ? { doctorId: spec.doctorId } : {}),
              ...(spec.doctorRoleType ? { doctorRoleType: spec.doctorRoleType } : {}),
              isActive: true,
            },
          },
          upsert: true,
        },
      };
    }),
  );

  if (ops.length === 0) return { total: 0, upserted: 0 };
  const res = await UserModel.bulkWrite(ops, { ordered: false });
  return { total: specs.length, upserted: res.upsertedCount };
}


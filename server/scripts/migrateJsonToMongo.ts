import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db.ts';
import { getConfig } from '../config/env.ts';
import {
  AuditLogModel,
  DepartmentModel,
  DoctorModel,
  HospitalModel,
  PatientModel,
  PromotionEventModel,
  ResourceModel,
  RevokedTokenModel,
  UserModel,
} from '../models/index.ts';
import { hashPasswordSafe, seedUsersForTenantInDb } from '../services/userSeedService.ts';
import { createSeedTenants } from '../../src/data/seedData.ts';
import type { HospitalTenant } from '../../src/types/medflow.ts';

const STORE_PATH = path.resolve(process.cwd(), '.data', 'medflow-store.json');

interface MigrationReport {
  hospitalId: string;
  hospitalName: string;
  sourceCounts: Record<string, number>;
  insertedCounts: Record<string, number>;
  verifiedCountsInMongo: Record<string, number>;
  nestedIntegrityVerified: boolean;
}

function loadSourceTenants(useSeedOnly: boolean): {
  sourceLabel: string;
  tenants: Record<string, HospitalTenant>;
} {
  if (!useSeedOnly && fs.existsSync(STORE_PATH)) {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, HospitalTenant>;
    if (parsed && Object.keys(parsed).length > 0) {
      return { sourceLabel: STORE_PATH, tenants: parsed };
    }
  }
  return {
    sourceLabel: 'src/data/seedData.ts (fallback)',
    tenants: createSeedTenants(),
  };
}

async function ensureIndexes(): Promise<void> {
  await Promise.all([
    HospitalModel.syncIndexes(),
    DepartmentModel.syncIndexes(),
    DoctorModel.syncIndexes(),
    PatientModel.syncIndexes(),
    ResourceModel.syncIndexes(),
    AuditLogModel.syncIndexes(),
    PromotionEventModel.syncIndexes(),
    UserModel.syncIndexes(),
    RevokedTokenModel.syncIndexes(),
  ]);
}

async function migrateTenant(
  tenant: HospitalTenant,
  forceOverwrite: boolean,
): Promise<MigrationReport> {
  const hospitalId = tenant.id.trim().toUpperCase();
  const [staffPasscodeHash, adminPasscodeHash] = await Promise.all([
    hashPasswordSafe(tenant.staffPasscode || 'staff123'),
    hashPasswordSafe(tenant.adminPasscode || 'admin123'),
  ]);

  const opKey = forceOverwrite ? '$set' : '$setOnInsert';

  // 1. Hospital tenant
  const hospitalRes = await HospitalModel.updateOne(
    { id: hospitalId },
    {
      [opKey]: {
        id: hospitalId,
        name: tenant.name,
        city: tenant.city,
        staffPasscodeHash,
        adminPasscodeHash,
        lastAiAnalysis: tenant.lastAiAnalysis ?? null,
      },
    },
    { upsert: true },
  );

  // 2. Departments
  const deptRes = tenant.departments.length
    ? await DepartmentModel.bulkWrite(
        tenant.departments.map((d) => ({
          updateOne: {
            filter: { hospitalId, code: d.code.toUpperCase() },
            update: {
              [opKey]: {
                hospitalId,
                ...d,
                code: d.code.toUpperCase(),
              },
            },
            upsert: true,
          },
        })),
        { ordered: false },
      )
    : null;

  // 3. Doctors (preserving qualifications[] & experienceHistory[])
  const doctorRes = tenant.doctors.length
    ? await DoctorModel.bulkWrite(
        tenant.doctors.map((d) => ({
          updateOne: {
            filter: { hospitalId, id: d.id },
            update: {
              [opKey]: {
                hospitalId,
                ...d,
                departmentCode: d.departmentCode.toUpperCase(),
              },
            },
            upsert: true,
          },
        })),
        { ordered: false },
      )
    : null;

  // 4. Patients (preserving vitals, outpatientDetails, inpatientDetails, timestamps)
  const patientRes = tenant.patients.length
    ? await PatientModel.bulkWrite(
        tenant.patients.map((p) => ({
          updateOne: {
            filter: { hospitalId, id: p.id },
            update: {
              [opKey]: {
                hospitalId,
                ...p,
                departmentCode: p.departmentCode.toUpperCase(),
              },
            },
            upsert: true,
          },
        })),
        { ordered: false },
      )
    : null;

  // 5. Hospital Resources
  const resourceRes = tenant.resources.length
    ? await ResourceModel.bulkWrite(
        tenant.resources.map((r) => ({
          updateOne: {
            filter: { hospitalId, id: r.id },
            update: {
              [opKey]: {
                hospitalId,
                ...r,
              },
            },
            upsert: true,
          },
        })),
        { ordered: false },
      )
    : null;

  // 6. Audit Logs
  const auditRes = tenant.auditLog.length
    ? await AuditLogModel.bulkWrite(
        tenant.auditLog.map((a) => ({
          updateOne: {
            filter: { hospitalId, id: a.id },
            update: {
              [opKey]: {
                hospitalId,
                ...a,
              },
            },
            upsert: true,
          },
        })),
        { ordered: false },
      )
    : null;

  // 7. Promotion Events
  const promoRes = (tenant.recentPromotions ?? []).length
    ? await PromotionEventModel.bulkWrite(
        tenant.recentPromotions.map((p) => ({
          updateOne: {
            filter: { hospitalId, id: p.id },
            update: {
              [opKey]: {
                hospitalId,
                ...p,
              },
            },
            upsert: true,
          },
        })),
        { ordered: false },
      )
    : null;

  // 8. Seed Staff/Physician/Admin User accounts (idempotent, never overwrites existing passwords)
  await seedUsersForTenantInDb(tenant, forceOverwrite);

  // Verify every source record ID exists in MongoDB and nested data is intact
  const [
    hospitalCount,
    deptCount,
    doctorDocs,
    patientDocs,
    resourceCount,
    auditCount,
    promoCount,
  ] = await Promise.all([
    HospitalModel.countDocuments({ id: hospitalId }),
    DepartmentModel.countDocuments({
      hospitalId,
      code: { $in: tenant.departments.map((d) => d.code.toUpperCase()) },
    }),
    DoctorModel.find({
      hospitalId,
      id: { $in: tenant.doctors.map((d) => d.id) },
    }).lean(),
    PatientModel.find({
      hospitalId,
      id: { $in: tenant.patients.map((p) => p.id) },
    }).lean(),
    ResourceModel.countDocuments({
      hospitalId,
      id: { $in: tenant.resources.map((r) => r.id) },
    }),
    AuditLogModel.countDocuments({
      hospitalId,
      id: { $in: tenant.auditLog.map((a) => a.id) },
    }),
    PromotionEventModel.countDocuments({
      hospitalId,
      id: { $in: (tenant.recentPromotions ?? []).map((p) => p.id) },
    }),
  ]);

  const sourceCounts: Record<string, number> = {
    hospitals: 1,
    departments: tenant.departments.length,
    doctors: tenant.doctors.length,
    patients: tenant.patients.length,
    resources: tenant.resources.length,
    auditLog: tenant.auditLog.length,
    recentPromotions: (tenant.recentPromotions ?? []).length,
  };

  const verifiedCountsInMongo: Record<string, number> = {
    hospitals: hospitalCount,
    departments: deptCount,
    doctors: doctorDocs.length,
    patients: patientDocs.length,
    resources: resourceCount,
    auditLog: auditCount,
    recentPromotions: promoCount,
  };

  // Verify nested arrays/subdocuments on doctors and patients
  let nestedIntegrityVerified = true;
  for (const srcDoc of tenant.doctors) {
    const dbDoc = doctorDocs.find((d) => d.id === srcDoc.id);
    if (
      !dbDoc ||
      (dbDoc.qualifications?.length ?? 0) !== srcDoc.qualifications.length ||
      (dbDoc.experienceHistory?.length ?? 0) !== srcDoc.experienceHistory.length
    ) {
      nestedIntegrityVerified = false;
      break;
    }
  }

  if (nestedIntegrityVerified) {
    for (const srcPat of tenant.patients) {
      const dbPat = patientDocs.find((p) => p.id === srcPat.id);
      if (!dbPat || !dbPat.vitals?.bp) {
        nestedIntegrityVerified = false;
        break;
      }
      if (srcPat.outpatientDetails && !dbPat.outpatientDetails?.visitType) {
        nestedIntegrityVerified = false;
        break;
      }
      if (srcPat.inpatientDetails && !dbPat.inpatientDetails?.category) {
        nestedIntegrityVerified = false;
        break;
      }
    }
  }

  for (const [key, expected] of Object.entries(sourceCounts)) {
    if (verifiedCountsInMongo[key] !== expected) {
      throw new Error(
        `Verification failed for ${hospitalId}.${key}: expected ${expected} source records in MongoDB, found ${verifiedCountsInMongo[key]}.`,
      );
    }
  }
  if (!nestedIntegrityVerified) {
    throw new Error(`Nested document integrity check failed for ${hospitalId}.`);
  }

  return {
    hospitalId,
    hospitalName: tenant.name,
    sourceCounts,
    insertedCounts: {
      hospitals: hospitalRes.upsertedCount,
      departments: deptRes?.upsertedCount ?? 0,
      doctors: doctorRes?.upsertedCount ?? 0,
      patients: patientRes?.upsertedCount ?? 0,
      resources: resourceRes?.upsertedCount ?? 0,
      auditLog: auditRes?.upsertedCount ?? 0,
      recentPromotions: promoRes?.upsertedCount ?? 0,
    },
    verifiedCountsInMongo,
    nestedIntegrityVerified,
  };
}

async function runMigration(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const useSeedOnly = args.has('--seed');
  const forceOverwrite = args.has('--force');

  const config = getConfig();
  const targetDbName = config.dbName;

  if (!targetDbName || targetDbName.toLowerCase() === 'medflow') {
    throw new Error(
      `Refusing to run migration against "${targetDbName}". Set DB_NAME=medflow_updated so the existing "medflow" database is never accessed or modified.`,
    );
  }

  const { sourceLabel, tenants } = loadSourceTenants(useSeedOnly);
  console.log(`[MedFlow Migrate] Source: ${sourceLabel}`);
  console.log(`[MedFlow Migrate] Target database (DB_NAME): ${targetDbName}`);
  console.log(
    `[MedFlow Migrate] Mode: ${forceOverwrite ? 'FORCE UPSERT (--force)' : 'IDEMPOTENT INSERT-IF-MISSING (safe)'}`,
  );

  await connectDatabase(targetDbName);
  if (mongoose.connection.name !== targetDbName) {
    throw new Error(
      `Aborting migration: connected to "${mongoose.connection.name}", expected "${targetDbName}".`,
    );
  }
  await ensureIndexes();

  const reports: MigrationReport[] = [];
  for (const tenant of Object.values(tenants)) {
    const report = await migrateTenant(tenant, forceOverwrite);
    reports.push(report);
  }

  console.log('\n[MedFlow Migrate] Migration & Verification Summary:');
  for (const r of reports) {
    console.log(`\nHospital: ${r.hospitalId} (${r.hospitalName})`);
    console.log('  Source counts:   ', JSON.stringify(r.sourceCounts));
    console.log('  Newly inserted:  ', JSON.stringify(r.insertedCounts));
    console.log('  Verified in DB:  ', JSON.stringify(r.verifiedCountsInMongo));
    console.log('  Nested intact:   ', r.nestedIntegrityVerified);
  }

  console.log('\n[MedFlow Migrate] Completed successfully. Original JSON backup left untouched.');
}

runMigration()
  .catch((err) => {
    console.error('[MedFlow Migrate] Failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });

import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import {
  DepartmentModel,
  DoctorModel,
  HospitalModel,
  RevokedTokenModel,
  UserModel,
} from '../models/index.ts';
import { appendAuditEntry, normalizeHospitalId } from '../services/hospitalStateService.ts';
import { signAuthToken, type AuthenticatedRequest } from '../middleware/auth.ts';
import { hashPasswordSafe } from '../services/userSeedService.ts';
import { getDoctorRoleLabel } from '../../src/utils/queueLogic.ts';
import {
  normalizeEmail,
  validateEmail,
  validateLoginPassword,
  validateRegistrationPassword,
} from '../../src/utils/authValidation.ts';
import type { DoctorProfile, DoctorRoleType, UserRole } from '../../src/types/medflow.ts';

// Precomputed valid bcrypt hash used for constant-time comparison when user email is absent
const DUMMY_BCRYPT_HASH = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8l1P7K4p8D5T1s6M9zQ3r5k2L8vW9S';

function normalizeDoctorRole(raw: unknown): DoctorRoleType {
  return String(raw ?? '').toUpperCase() === 'WORKING' ? 'WORKING' : 'CONSULTING';
}

function parseUserRole(raw: unknown): UserRole | null {
  const up = String(raw ?? '').toUpperCase();
  if (up === 'RECEPTIONIST' || up === 'PHYSICIAN' || up === 'ADMIN') {
    return up;
  }
  return null;
}

export async function listHospitals(_req: Request, res: Response): Promise<void> {
  const [hospitals, departments, doctors] = await Promise.all([
    HospitalModel.find({}).sort({ id: 1 }).lean(),
    DepartmentModel.find({}).lean(),
    DoctorModel.find({}).lean(),
  ]);

  const list = hospitals.map((h) => ({
    id: h.id,
    name: h.name,
    city: h.city,
    departments: departments
      .filter((d) => d.hospitalId === h.id)
      .map((dept) => ({
        code: dept.code,
        name: dept.name,
        floor: dept.floor,
      })),
    doctors: doctors
      .filter((d) => d.hospitalId === h.id)
      .map((d) => ({
        id: d.id,
        name: d.name,
        credentials: d.credentials,
        title: d.title,
        roleType: d.roleType,
        departmentCode: d.departmentCode,
        yearsExperience: d.yearsExperience,
        avatarUrl: d.avatarUrl,
        avatarCrop: d.avatarCrop,
      })),
  }));

  res.json({ hospitals: list });
}

export async function login(req: Request, res: Response): Promise<void> {
  const body = req.body ?? {};
  const rawEmail = body.email;
  const rawPassword = body.password ?? body.passcode;
  const rawHospitalId = body.hospitalId;
  const parsedRole = parseUserRole(body.role);

  const fieldErrors: Record<string, string> = {};
  const emailErr = validateEmail(rawEmail);
  if (emailErr) fieldErrors.email = emailErr;

  const passwordErr = validateLoginPassword(rawPassword);
  if (passwordErr) fieldErrors.password = passwordErr;

  if (!rawHospitalId || typeof rawHospitalId !== 'string' || !rawHospitalId.trim()) {
    fieldErrors.hospitalId = 'Hospital ID is required.';
  }

  if (!parsedRole) {
    fieldErrors.role = 'Valid terminal role is required.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    const firstError =
      fieldErrors.email ??
      fieldErrors.password ??
      fieldErrors.hospitalId ??
      fieldErrors.role ??
      'Please check the required login fields.';
    res.status(400).json({ error: firstError, errors: fieldErrors });
    return;
  }

  const normalizedEmail = normalizeEmail(rawEmail);
  const suppliedPassword = String(rawPassword);
  const hospitalId = normalizeHospitalId(rawHospitalId);

  const user = await UserModel.findOne({ email: normalizedEmail })
    .select('+passwordHash')
    .lean();

  // Always run bcrypt.compare so response timing cannot reveal whether an email exists
  const passwordMatches = await bcrypt.compare(
    suppliedPassword,
    user?.passwordHash ?? DUMMY_BCRYPT_HASH,
  );

  if (
    !user ||
    !user.isActive ||
    !passwordMatches ||
    user.hospitalId.toUpperCase() !== hospitalId ||
    user.role !== parsedRole
  ) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const hospital = await HospitalModel.findOne({ id: hospitalId }).lean();
  if (!hospital) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  let departmentCode = user.departmentCode?.toUpperCase();
  let doctorRoleType = user.doctorRoleType as DoctorRoleType | undefined;
  let displayName = user.displayName;
  let subtitle = user.subtitle;

  if (user.role === 'PHYSICIAN' && user.doctorId) {
    const doctor = await DoctorModel.findOne({ hospitalId, id: user.doctorId }).lean();
    if (doctor) {
      departmentCode = doctor.departmentCode.toUpperCase();
      doctorRoleType = doctor.roleType as DoctorRoleType;
      displayName = `${doctor.name}, ${doctor.credentials}`;
      subtitle = `${getDoctorRoleLabel(doctorRoleType)} · ${departmentCode}`;
    }
  }

  const token = signAuthToken({
    sub: user.id,
    email: user.email,
    hospitalId: hospital.id,
    role: user.role as UserRole,
    displayName,
    ...(user.doctorId ? { doctorId: user.doctorId } : {}),
    ...(doctorRoleType ? { doctorRoleType } : {}),
    ...(departmentCode ? { departmentCode } : {}),
  });

  res.json({
    session: {
      hospitalId: hospital.id,
      hospitalName: hospital.name,
      role: user.role,
      email: user.email,
      displayName,
      subtitle,
      ...(user.doctorId ? { doctorId: user.doctorId } : {}),
      ...(doctorRoleType ? { doctorRoleType } : {}),
      ...(departmentCode ? { departmentCode } : {}),
      token,
    },
  });
}

export async function register(req: Request, res: Response): Promise<void> {
  const body = req.body ?? {};
  const rawEmail = body.email;
  const rawPassword = body.password ?? body.passcode;
  const rawHospitalId = body.hospitalId;
  const parsedRole = parseUserRole(body.role);
  const rawName = String(body.fullName ?? body.doctorName ?? body.displayName ?? '').trim();

  const fieldErrors: Record<string, string> = {};
  const emailErr = validateEmail(rawEmail);
  if (emailErr) fieldErrors.email = emailErr;

  const passwordErr = validateRegistrationPassword(rawPassword);
  if (passwordErr) fieldErrors.password = passwordErr;

  if (!rawHospitalId || typeof rawHospitalId !== 'string' || !rawHospitalId.trim()) {
    fieldErrors.hospitalId = 'Hospital ID is required.';
  }

  if (!parsedRole) {
    fieldErrors.role = 'Valid terminal role is required.';
  }

  if (rawName.length < 2) {
    fieldErrors.fullName = 'Full name must be at least 2 characters.';
  }

  if (Object.keys(fieldErrors).length > 0 || !parsedRole) {
    const firstError =
      fieldErrors.email ??
      fieldErrors.password ??
      fieldErrors.fullName ??
      fieldErrors.hospitalId ??
      fieldErrors.role ??
      'Please fix the highlighted registration fields.';
    res.status(400).json({ error: firstError, errors: fieldErrors });
    return;
  }

  const verifiedRole: UserRole = parsedRole;
  const normalizedEmail = normalizeEmail(rawEmail);
  const hospitalId = normalizeHospitalId(rawHospitalId);

  const [hospital, existingUser] = await Promise.all([
    HospitalModel.findOne({ id: hospitalId }).lean(),
    UserModel.findOne({ email: normalizedEmail }).lean(),
  ]);

  if (!hospital) {
    res.status(404).json({
      error: `Hospital ID "${hospitalId}" was not found.`,
      errors: { hospitalId: `Hospital ID "${hospitalId}" was not found.` },
    });
    return;
  }

  if (existingUser) {
    res.status(409).json({
      error: 'An account with this email already exists.',
      errors: { email: 'An account with this email already exists.' },
    });
    return;
  }

  const passwordHash = await hashPasswordSafe(String(rawPassword));
  const userId = `usr-${crypto.randomBytes(4).toString('hex')}`;

  let displayName = rawName;
  let subtitle =
    verifiedRole === 'ADMIN' ? 'Hospital Administrator' : 'Dual-Queue Intake Desk';
  let doctorId: string | undefined;
  let doctorRoleType: DoctorRoleType | undefined;
  let departmentCode: string | undefined;

  if (verifiedRole === 'PHYSICIAN') {
    const departments = await DepartmentModel.find({ hospitalId }).lean();
    const requestedDept = String(body.departmentCode ?? '').trim().toUpperCase();
    const validDept = departments.find((d) => d.code === requestedDept) ?? departments[0];
    if (!validDept) {
      res.status(400).json({ error: 'No departments configured for this hospital.' });
      return;
    }

    const chosenTrack = normalizeDoctorRole(body.doctorRoleType);
    const formattedName = /^dr\.?\s/i.test(rawName) ? rawName : `Dr. ${rawName}`;
    const createdDoctor: DoctorProfile = {
      id: `doc-${crypto.randomBytes(4).toString('hex')}`,
      name: formattedName,
      credentials: 'MD',
      title:
        chosenTrack === 'WORKING'
          ? `Attending ${validDept.name} Surgeon & Inpatient Physician`
          : `Consulting ${validDept.name} Physician`,
      roleType: chosenTrack,
      departmentCode: validDept.code,
      licenseNumber: `MED-${validDept.code}-${Math.floor(1000 + Math.random() * 9000)}`,
      avatarUrl: '',
      yearsExperience: 6,
      proceduresPerformed: chosenTrack === 'WORKING' ? 280 : 90,
      publicationsCount: 4,
      bio:
        chosenTrack === 'WORKING'
          ? `Registered as an on-duty Working Doctor managing inpatient admissions, operations, and ward care for ${validDept.name}.`
          : `Registered as an on-duty Consulting Doctor managing outpatient clinic consultations and diagnostic reviews for ${validDept.name}.`,
      consultationHours:
        chosenTrack === 'CONSULTING' ? 'Mon–Fri · 08:30–16:30' : 'Post-op follow-up rounds',
      surgicalDays:
        chosenTrack === 'WORKING' ? 'Mon–Fri · Inpatient & OR Schedule' : 'Outpatient clinic track',
      officeRoom: `${validDept.floor}`,
      languages: ['English'],
      boardCertifications: [`Board Eligible — ${validDept.name}`],
      specialties:
        chosenTrack === 'WORKING'
          ? ['Inpatient Admission Management', 'Surgical & Operative Care']
          : ['Outpatient Consultation', 'Diagnostic Triage'],
      acceptsOutpatient: chosenTrack === 'CONSULTING',
      acceptsInpatient: chosenTrack === 'WORKING',
      qualifications: [
        {
          id: `q-${crypto.randomBytes(3).toString('hex')}`,
          degree: 'MD',
          field: validDept.name,
          institution: hospital.name,
          year: 2020,
        },
      ],
      experienceHistory: [
        {
          id: `e-${crypto.randomBytes(3).toString('hex')}`,
          role: chosenTrack === 'WORKING' ? 'Working Attending Physician' : 'Consulting Physician',
          department: validDept.name,
          institution: hospital.name,
          location: hospital.city,
          startYear: 2022,
          endYear: null,
          summary: `Active ${chosenTrack === 'WORKING' ? 'inpatient & surgical' : 'outpatient consultation'} physician.`,
        },
      ],
    };

    await DoctorModel.create({
      hospitalId: hospital.id,
      ...createdDoctor,
    });

    doctorId = createdDoctor.id;
    doctorRoleType = chosenTrack;
    departmentCode = validDept.code;
    displayName = `${createdDoctor.name}, ${createdDoctor.credentials}`;
    subtitle = `${getDoctorRoleLabel(chosenTrack)} · ${validDept.code}`;
  }

  await UserModel.create({
    id: userId,
    email: normalizedEmail,
    passwordHash,
    role: verifiedRole,
    hospitalId: hospital.id,
    displayName,
    subtitle,
    ...(departmentCode ? { departmentCode } : {}),
    ...(doctorId ? { doctorId } : {}),
    ...(doctorRoleType ? { doctorRoleType } : {}),
    isActive: true,
  });

  await appendAuditEntry(
    hospital.id,
    displayName,
    verifiedRole,
    'Registered Staff Account',
    `${displayName} (${verifiedRole})`,
    departmentCode ? `Department: ${departmentCode}` : `Facility: ${hospital.id}`,
  );

  const token = signAuthToken({
    sub: userId,
    email: normalizedEmail,
    hospitalId: hospital.id,
    role: verifiedRole,
    displayName,
    ...(doctorId ? { doctorId } : {}),
    ...(doctorRoleType ? { doctorRoleType } : {}),
    ...(departmentCode ? { departmentCode } : {}),
  });

  res.status(201).json({
    session: {
      hospitalId: hospital.id,
      hospitalName: hospital.name,
      role: verifiedRole,
      email: normalizedEmail,
      displayName,
      subtitle,
      ...(doctorId ? { doctorId } : {}),
      ...(doctorRoleType ? { doctorRoleType } : {}),
      ...(departmentCode ? { departmentCode } : {}),
      token,
    },
  });
}

export async function logout(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const expiresAt = req.auth.exp
    ? new Date(req.auth.exp * 1000)
    : new Date(Date.now() + 12 * 60 * 60 * 1000);

  await RevokedTokenModel.updateOne(
    { jti: req.auth.jti },
    { $set: { jti: req.auth.jti, expiresAt } },
    { upsert: true },
  );

  res.json({ ok: true, message: 'Signed out successfully.' });
}

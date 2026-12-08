import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { DepartmentModel, DoctorModel, HospitalModel } from '../models/index.ts';
import { appendAuditEntry, normalizeHospitalId } from '../services/hospitalStateService.ts';
import { signAuthToken } from '../middleware/auth.ts';
import { getDoctorRoleLabel } from '../../src/utils/queueLogic.ts';
import type { DoctorProfile, DoctorRoleType, UserRole } from '../../src/types/medflow.ts';

function normalizeDoctorRole(raw: unknown): DoctorRoleType {
  return String(raw ?? '').toUpperCase() === 'WORKING' ? 'WORKING' : 'CONSULTING';
}

function normalizeNameForMatch(raw: string): string {
  return raw
    .trim()
    .replace(/^dr\.?\s+/i, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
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
  const { hospitalId: rawHospitalId, passcode, role, doctorId, doctorName, doctorRoleType, departmentCode } =
    req.body ?? {};
  const hospitalId = normalizeHospitalId(rawHospitalId);

  const hospital = await HospitalModel.findOne({ id: hospitalId })
    .select('+staffPasscodeHash +adminPasscodeHash')
    .lean();

  if (!hospital) {
    res.status(404).json({ error: `Hospital ID "${rawHospitalId || ''}" was not found.` });
    return;
  }

  const normalizedRole = String(role ?? '').toUpperCase() as UserRole;
  const supplied = String(passcode ?? '').trim();

  if (normalizedRole === 'ADMIN') {
    const validAdmin = await bcrypt.compare(supplied, hospital.adminPasscodeHash);
    if (!validAdmin) {
      res.status(401).json({ error: 'Invalid administrator passcode for this hospital.' });
      return;
    }

    const displayName = 'Dr. Arthur Vance';
    const token = signAuthToken({
      hospitalId: hospital.id,
      role: 'ADMIN',
      displayName,
    });

    res.json({
      session: {
        hospitalId: hospital.id,
        hospitalName: hospital.name,
        role: 'ADMIN',
        displayName,
        subtitle: 'Chief Hospital Administrator',
        token,
      },
    });
    return;
  }

  const validStaff = await bcrypt.compare(supplied, hospital.staffPasscodeHash);
  if (!validStaff) {
    res.status(401).json({ error: 'Invalid shared staff passcode for this hospital.' });
    return;
  }

  if (normalizedRole === 'PHYSICIAN') {
    const typedName = String(doctorName ?? '').trim();
    const requestedTrack = doctorRoleType ? normalizeDoctorRole(doctorRoleType) : undefined;
    const requestedDept = String(departmentCode ?? '').trim().toUpperCase();

    const [doctors, departments] = await Promise.all([
      DoctorModel.find({ hospitalId: hospital.id }).lean(),
      DepartmentModel.find({ hospitalId: hospital.id }).lean(),
    ]);

    let doctor: DoctorProfile | undefined;

    if (typedName) {
      const needle = normalizeNameForMatch(typedName);
      doctor = doctors.find(
        (d) =>
          normalizeNameForMatch(d.name) === needle ||
          d.name.trim().toLowerCase() === typedName.toLowerCase(),
      ) as unknown as DoctorProfile | undefined;
    } else if (doctorId) {
      doctor = doctors.find((d) => d.id === doctorId) as unknown as DoctorProfile | undefined;
    } else {
      res.status(400).json({ error: 'Please enter your name and choose Consulting or Working Doctor.' });
      return;
    }

    if (doctor) {
      const activeRoleType = requestedTrack ?? doctor.roleType;
      const activeDept =
        requestedDept && departments.some((d) => d.code === requestedDept)
          ? requestedDept
          : doctor.departmentCode;
      const displayName = `${doctor.name}, ${doctor.credentials}`;
      const token = signAuthToken({
        hospitalId: hospital.id,
        role: 'PHYSICIAN',
        displayName,
        doctorId: doctor.id,
      });

      res.json({
        session: {
          hospitalId: hospital.id,
          hospitalName: hospital.name,
          role: 'PHYSICIAN',
          displayName,
          subtitle: `${getDoctorRoleLabel(activeRoleType)} · ${activeDept}`,
          doctorId: doctor.id,
          doctorRoleType: activeRoleType,
          departmentCode: activeDept,
          token,
        },
      });
      return;
    }

    // Register newly signed-in physician cleanly in MongoDB roster so their session persists across reloads
    const chosenTrack: DoctorRoleType = requestedTrack ?? 'CONSULTING';
    const validDept = departments.find((d) => d.code === requestedDept) ?? departments[0];
    if (!validDept) {
      res.status(400).json({ error: 'No departments configured for this hospital.' });
      return;
    }

    const formattedName = /^dr\.?\s/i.test(typedName) ? typedName : `Dr. ${typedName}`;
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
          ? `Signed in as an on-duty Working Doctor managing inpatient admissions, operations, and ward care for ${validDept.name}.`
          : `Signed in as an on-duty Consulting Doctor managing outpatient clinic consultations and diagnostic reviews for ${validDept.name}.`,
      consultationHours: chosenTrack === 'CONSULTING' ? 'Mon–Fri · 08:30–16:30' : 'Post-op follow-up rounds',
      surgicalDays: chosenTrack === 'WORKING' ? 'Mon–Fri · Inpatient & OR Schedule' : 'Outpatient clinic track',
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

    await appendAuditEntry(
      hospital.id,
      createdDoctor.name,
      'PHYSICIAN',
      'Physician Signed In (New Profile)',
      `${createdDoctor.name} (${validDept.code})`,
      `Track: ${getDoctorRoleLabel(chosenTrack)}`,
    );

    const displayName = `${createdDoctor.name}, ${createdDoctor.credentials}`;
    const token = signAuthToken({
      hospitalId: hospital.id,
      role: 'PHYSICIAN',
      displayName,
      doctorId: createdDoctor.id,
    });

    res.json({
      session: {
        hospitalId: hospital.id,
        hospitalName: hospital.name,
        role: 'PHYSICIAN',
        displayName,
        subtitle: `${getDoctorRoleLabel(chosenTrack)} · ${validDept.code}`,
        doctorId: createdDoctor.id,
        doctorRoleType: chosenTrack,
        departmentCode: validDept.code,
        token,
      },
    });
    return;
  }

  const displayName = 'Main Desk Reception';
  const token = signAuthToken({
    hospitalId: hospital.id,
    role: 'RECEPTIONIST',
    displayName,
  });

  res.json({
    session: {
      hospitalId: hospital.id,
      hospitalName: hospital.name,
      role: 'RECEPTIONIST',
      displayName,
      subtitle: 'Dual-Queue Intake Desk',
      token,
    },
  });
}


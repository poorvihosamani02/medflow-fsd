import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAddToQueue,
  computeDepartmentStats,
  computeDoctorTotalYears,
  computeQueueSummary,
  convertPatientQueueType,
  exportPatientsToCsv,
  filterDoctorsByQueueType,
  filterQueuePatients,
  findExistingPatientByName,
  generateNextTicket,
  promoteHighestPriorityWaitlisted,
  sortDoctorExperience,
  validateDoctorInput,
  validatePatientInput,
} from './queueLogic';
import type { Department, DoctorExperienceItem, DoctorProfile, PatientRecord } from '../types/medflow';

const sampleDepts: Department[] = [
  { code: 'CARD', name: 'Cardiology', floor: '3rd Floor', opdQuota: 2, ipdQuota: 2 },
  { code: 'ORTH', name: 'Orthopedics', floor: '4th Floor', opdQuota: 4, ipdQuota: 2 },
];

function makePatient(overrides: Partial<PatientRecord>): PatientRecord {
  return {
    id: 'p-1',
    ticketNumber: 'OPD-CARD-01',
    mrn: 'MED-9001',
    name: 'Eleanor Vance',
    age: 58,
    gender: 'Female',
    phone: '555-0101',
    queueType: 'OUTPATIENT',
    departmentCode: 'CARD',
    assignedDoctorId: 'doc-1',
    acuity: 'MODERATE',
    status: 'WAITING',
    chiefPresentation: 'Routine cardiac follow-up',
    vitals: { bp: '128/82', hr: 76, spo2: 98, tempC: 36.7 },
    allergies: 'None',
    clinicalNotes: '',
    createdAt: '2026-12-07T08:00:00.000Z',
    updatedAt: '2026-12-07T08:00:00.000Z',
    ...overrides,
  };
}

test('generateNextTicket separates OPD and IPD numbering per department', () => {
  const existing: PatientRecord[] = [
    makePatient({ id: '1', ticketNumber: 'OPD-CARD-01', queueType: 'OUTPATIENT' }),
    makePatient({ id: '2', ticketNumber: 'OPD-CARD-03', queueType: 'OUTPATIENT' }),
    makePatient({ id: '3', ticketNumber: 'IPD-CARD-01', queueType: 'INPATIENT' }),
    makePatient({ id: '4', ticketNumber: 'IPD-ORTH-02', departmentCode: 'ORTH', queueType: 'INPATIENT' }),
  ];

  assert.equal(generateNextTicket(existing, 'CARD', 'OUTPATIENT'), 'OPD-CARD-04');
  assert.equal(generateNextTicket(existing, 'CARD', 'INPATIENT'), 'IPD-CARD-02');
  assert.equal(generateNextTicket(existing, 'ORTH', 'OUTPATIENT'), 'OPD-ORTH-01');
  assert.equal(generateNextTicket(existing, 'ORTH', 'INPATIENT'), 'IPD-ORTH-03');
});

test('filterQueuePatients isolates seated OPD, seated IPD, and waitlisted queues with acuity + AI score sorting', () => {
  const list: PatientRecord[] = [
    makePatient({ id: '1', ticketNumber: 'OPD-CARD-01', queueType: 'OUTPATIENT', acuity: 'HIGH', aiPriorityScore: 68, createdAt: '2026-12-07T08:00:00.000Z' }),
    makePatient({ id: '2', ticketNumber: 'OPD-CARD-02', queueType: 'OUTPATIENT', acuity: 'HIGH', aiPriorityScore: 89, createdAt: '2026-12-07T08:30:00.000Z' }),
    makePatient({ id: '3', ticketNumber: 'OPD-CARD-03', queueType: 'OUTPATIENT', acuity: 'MODERATE', status: 'IN_CONSULT', createdAt: '2026-12-07T08:15:00.000Z' }),
    makePatient({ id: '4', ticketNumber: 'OPD-CARD-04', queueType: 'OUTPATIENT', acuity: 'CRITICAL', status: 'WAITLISTED' }),
    makePatient({ id: '5', ticketNumber: 'IPD-CARD-01', queueType: 'INPATIENT', acuity: 'HIGH', status: 'PRE_OP' }),
    makePatient({ id: '6', ticketNumber: 'OPD-CARD-05', queueType: 'OUTPATIENT', status: 'COMPLETED' }),
  ];

  const opdSeated = filterQueuePatients(list, { queueType: 'OUTPATIENT' });
  assert.deepEqual(opdSeated.map((p) => p.id), ['3', '2', '1']);

  const opdWaitlist = filterQueuePatients(list, { queueType: 'OUTPATIENT', onlyWaitlisted: true });
  assert.deepEqual(opdWaitlist.map((p) => p.id), ['4']);
});

test('promoteHighestPriorityWaitlisted seats highest priority patient regardless of earlier low-priority arrival', () => {
  // CARD opdQuota is 2; 1 patient just completed so 1 seated remains -> 1 vacant seat
  const patients: PatientRecord[] = [
    makePatient({ id: 'done', status: 'COMPLETED', seatLabel: 'Clinic 3A · Room 2' }),
    makePatient({ id: 'seated', ticketNumber: 'OPD-CARD-02', status: 'WAITING' }),
    makePatient({
      id: 'wl-low',
      ticketNumber: 'OPD-CARD-03',
      name: 'Harold Jenkins',
      acuity: 'LOW',
      status: 'WAITLISTED',
      createdAt: '2026-12-07T07:30:00.000Z', // arrived EARLIER
    }),
    makePatient({
      id: 'wl-crit',
      ticketNumber: 'OPD-CARD-04',
      name: 'Diane Morales',
      acuity: 'CRITICAL',
      aiPriorityScore: 95,
      status: 'WAITLISTED',
      createdAt: '2026-12-07T08:45:00.000Z', // arrived LATER but CRITICAL
      outpatientDetails: { visitType: 'URGENT_WALK_IN', referralSource: 'Walk-in', estimatedDurationMin: 30 },
    }),
  ];

  const { promoted, updatedPatients } = promoteHighestPriorityWaitlisted(
    patients,
    sampleDepts[0],
    'OUTPATIENT',
    '2026-12-07T09:00:00.000Z',
    'Clinic 3A · Room 2',
  );

  assert.ok(promoted);
  assert.equal(promoted.id, 'wl-crit');
  assert.equal(promoted.status, 'WAITING');
  assert.equal(promoted.seatLabel, 'Clinic 3A · Room 2');
  assert.equal(promoted.outpatientDetails?.examRoom, 'Clinic 3A · Room 2');
  assert.equal(updatedPatients.find((p) => p.id === 'wl-low')?.status, 'WAITLISTED');
});

test('promoteHighestPriorityWaitlisted does nothing when department is still at full capacity', () => {
  const patients: PatientRecord[] = [
    makePatient({ id: 's1', status: 'IN_CONSULT' }),
    makePatient({ id: 's2', status: 'WAITING' }),
    makePatient({ id: 'wl', status: 'WAITLISTED', acuity: 'CRITICAL' }),
  ];

  const result = promoteHighestPriorityWaitlisted(patients, sampleDepts[0], 'OUTPATIENT', '2026-12-07T09:00:00.000Z');
  assert.equal(result.promoted, null);
  assert.equal(result.updatedPatients.find((p) => p.id === 'wl')?.status, 'WAITLISTED');
});

test('separate OPD and IPD quotas exclude WAITLISTED overflow from seated counts', () => {
  const patients: PatientRecord[] = [
    makePatient({ id: '1', queueType: 'INPATIENT', status: 'PRE_OP' }),
    makePatient({ id: '2', queueType: 'INPATIENT', status: 'WAITING' }),
    makePatient({ id: '3', queueType: 'INPATIENT', status: 'WAITLISTED' }),
    makePatient({ id: '4', queueType: 'OUTPATIENT', status: 'WAITING' }),
  ];

  const ipdCheck = canAddToQueue(sampleDepts[0], patients, 'INPATIENT');
  assert.equal(ipdCheck.allowed, false);
  assert.equal(ipdCheck.active, 2);
  assert.equal(ipdCheck.waitlisted, 1);

  const stats = computeDepartmentStats(sampleDepts, patients);
  assert.equal(stats[0].ipdFull, true);
  assert.equal(stats[0].ipdWaitlisted, 1);
  assert.equal(stats[0].opdFull, false);
});

test('findExistingPatientByName detects returning patients case-insensitively with extra whitespace', () => {
  const patients: PatientRecord[] = [
    makePatient({ id: '1', mrn: 'MED-9001', name: 'Eleanor Vance', status: 'COMPLETED', updatedAt: '2026-12-06T10:00:00.000Z' }),
    makePatient({ id: '2', mrn: 'MED-9001', name: 'Eleanor Vance', status: 'IN_CONSULT', updatedAt: '2026-12-07T09:00:00.000Z' }),
  ];

  const hit = findExistingPatientByName(patients, '  eleanor   VANCE ');
  assert.ok(hit);
  assert.equal(hit.existing.mrn, 'MED-9001');
  assert.equal(hit.existing.id, '2');
  assert.equal(hit.priorVisits, 2);

  assert.equal(findExistingPatientByName(patients, 'Brand New Patient'), null);
});

test('filterDoctorsByQueueType pairs OUTPATIENT with CONSULTING doctors and INPATIENT with WORKING doctors', () => {
  const docs = [
    { id: 'd-c', departmentCode: 'CARD', roleType: 'CONSULTING' },
    { id: 'd-w', departmentCode: 'CARD', roleType: 'WORKING' },
  ] as DoctorProfile[];

  assert.deepEqual(filterDoctorsByQueueType(docs, 'CARD', 'OUTPATIENT').primary.map((d) => d.id), ['d-c']);
  assert.deepEqual(filterDoctorsByQueueType(docs, 'CARD', 'INPATIENT').primary.map((d) => d.id), ['d-w']);
});

test('convertPatientQueueType escalates outpatient to inpatient (including waitlisted if full)', () => {
  const existing: PatientRecord[] = [
    makePatient({ id: '1', ticketNumber: 'OPD-CARD-01', queueType: 'OUTPATIENT', status: 'IN_CONSULT' }),
    makePatient({ id: '2', ticketNumber: 'IPD-CARD-02', queueType: 'INPATIENT', status: 'WAITING' }),
  ];

  const escalated = convertPatientQueueType(existing[0], existing, 'INPATIENT', '2026-12-07T09:45:00.000Z', {
    waitlistIfFull: true,
    note: 'Requires urgent angiogram & stent.',
    inpatientDetails: {
      category: 'SURGERY',
      plannedProcedure: 'Coronary Angiography & Stent',
      admissionReason: 'Unstable angina',
      wardPreference: 'Cardiac ICU',
      anesthesiaType: 'Local + Sedation',
      estimatedStayDays: 3,
      fastingConfirmed: true,
      preOpCleared: false,
    },
  });

  assert.equal(escalated.queueType, 'INPATIENT');
  assert.equal(escalated.ticketNumber, 'IPD-CARD-03');
  assert.equal(escalated.status, 'WAITLISTED');
  assert.match(escalated.clinicalNotes, /OPD-CARD-01 → IPD-CARD-03/);
});

test('sortDoctorExperience puts active roles first and computeDoctorTotalYears merges overlaps', () => {
  const history: DoctorExperienceItem[] = [
    { id: 'h1', role: 'Resident', department: 'Surgery', institution: 'City General', location: 'Boston, MA', startYear: 2010, endYear: 2014, summary: 'Residency' },
    { id: 'h2', role: 'Attending', department: 'Ortho', institution: 'St. Jude', location: 'Chicago, IL', startYear: 2018, endYear: null, summary: 'Lead' },
    { id: 'h3', role: 'Fellow', department: 'Trauma', institution: 'Mayo Clinic', location: 'Rochester, MN', startYear: 2013, endYear: 2017, summary: 'Fellowship' },
  ];

  assert.deepEqual(sortDoctorExperience(history).map((h) => h.id), ['h2', 'h3', 'h1']);
  assert.equal(computeDoctorTotalYears(history, 2026), 15);
});

test('validation, summary counts, and CSV export handle dual queues & waitlist', () => {
  const errors = validatePatientInput({
    name: 'A',
    age: 40,
    gender: 'Male',
    phone: '',
    queueType: 'INPATIENT',
    departmentCode: 'ORTH',
    assignedDoctorId: 'doc-2',
    acuity: 'HIGH',
    chiefPresentation: 'Knee tear',
    vitals: { bp: '120/80', hr: 80, spo2: 99, tempC: 36.8 },
    allergies: 'None',
    inpatientDetails: {
      category: 'SURGERY',
      plannedProcedure: '',
      admissionReason: '',
      wardPreference: '',
      anesthesiaType: 'General',
      estimatedStayDays: 0,
      fastingConfirmed: false,
      preOpCleared: false,
    },
  });
  assert.ok(errors.name && errors.phone && errors.plannedProcedure);
  assert.ok(validateDoctorInput({ name: 'Dr', bio: 'short', qualifications: [] }).qualifications);

  const summary = computeQueueSummary([
    makePatient({ id: '1', queueType: 'OUTPATIENT', status: 'WAITING', acuity: 'LOW' }),
    makePatient({ id: '2', queueType: 'OUTPATIENT', status: 'WAITLISTED', acuity: 'CRITICAL' }),
    makePatient({ id: '3', queueType: 'INPATIENT', status: 'IN_SURGERY', acuity: 'HIGH' }),
    makePatient({ id: '4', queueType: 'INPATIENT', status: 'COMPLETED', acuity: 'MODERATE' }),
  ]);
  assert.equal(summary.totalActive, 2);
  assert.equal(summary.totalWaitlisted, 1);
  assert.equal(summary.opdWaitlisted, 1);
  assert.equal(summary.completedToday, 1);

  const csv = exportPatientsToCsv(
    [makePatient({ name: 'Sterling, Marcus', returningPatient: true, aiPriorityScore: 84 })],
    [],
  );
  assert.match(csv, /"Sterling, Marcus"/);
  assert.match(csv, /,Yes,/);
  assert.match(csv, /,84,/);
});

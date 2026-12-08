import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Building2, Eye, EyeOff, Lock, Mail, Stethoscope, User, Wrench } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { DoctorAvatar } from './DoctorAvatar';
import {
  ApiError,
  fetchHospitals,
  loginTerminal,
  registerTerminal,
  type LoginHospitalSummary,
} from '../utils/api';
import { getDoctorRoleShortLabel } from '../utils/queueLogic';
import {
  normalizeEmail,
  validateEmail,
  validateLoginPassword,
  validateRegistrationPassword,
} from '../utils/authValidation';
import type { AuthSession, DoctorRoleType, UserRole } from '../types/medflow';

interface LoginPortalProps {
  onLogin: (session: AuthSession) => void;
}

const ROLE_META: Record<
  UserRole,
  { label: string; title: string; subtitle: string; cta: string; passcodeLabel: string; passcodeHint: string }
> = {
  RECEPTIONIST: {
    label: 'Receptionist',
    title: 'Reception Terminal',
    subtitle: 'Manage separate outpatient consultation, inpatient surgical, and full-capacity priority waitlist queues.',
    cta: 'Enter Reception Terminal',
    passcodeLabel: 'Password',
    passcodeHint: 'Account password',
  },
  PHYSICIAN: {
    label: 'Physician',
    title: 'Physician Terminal',
    subtitle: 'Sign in with your email and choose Consulting Doctor (OPD) or Working Doctor (Admissions & Surgery).',
    cta: 'Enter Physician Terminal',
    passcodeLabel: 'Password',
    passcodeHint: 'Account password',
  },
  ADMIN: {
    label: 'Administrator',
    title: 'Administrator Console',
    subtitle: 'Configure OPD/IPD department quotas, dual-track physician histories, and hospital resources.',
    cta: 'Enter Admin Console',
    passcodeLabel: 'Administrator Password',
    passcodeHint: 'Restricted hospital admin key',
  },
};

function normalizeDocName(raw: string): string {
  return raw
    .trim()
    .replace(/^dr\.?\s+/i, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function getHospitalDomain(hospitalId: string): string {
  return hospitalId.trim().toUpperCase() === 'HOSP-402'
    ? 'northgate.medflow.org'
    : 'stjude.medflow.org';
}

function buildDoctorEmailFromName(doctorName: string, hospitalId: string): string {
  const clean = doctorName
    .trim()
    .replace(/^dr\.?\s+/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim()
    .replace(/\s+/g, '.');
  return `${clean || 'physician'}@${getHospitalDomain(hospitalId)}`;
}

function getDemoCredentials(
  hospitalId: string,
  role: UserRole,
  doctorRoleType: DoctorRoleType,
  hospitals: LoginHospitalSummary[],
): {
  targetHosp: string;
  email: string;
  password: string;
  doctorName?: string;
  departmentCode?: string;
} {
  const normalized = hospitalId.trim().toUpperCase();
  const targetHosp = normalized === 'HOSP-402' ? 'HOSP-402' : 'HOSP-701';
  const domain = getHospitalDomain(targetHosp);
  const password =
    targetHosp === 'HOSP-402'
      ? role === 'ADMIN'
        ? 'admin402'
        : 'north123'
      : role === 'ADMIN'
        ? 'admin123'
        : 'staff123';

  if (role === 'ADMIN') {
    return { targetHosp, email: `admin@${domain}`, password };
  }
  if (role === 'RECEPTIONIST') {
    return { targetHosp, email: `reception@${domain}`, password };
  }

  const hospObj = hospitals.find((h) => h.id === targetHosp);
  const sampleDoc =
    hospObj?.doctors.find((d) => d.roleType === doctorRoleType) ?? hospObj?.doctors[0];
  const doctorName =
    sampleDoc?.name ??
    (targetHosp === 'HOSP-402'
      ? doctorRoleType === 'WORKING'
        ? 'Dr. Amara Sharma'
        : 'Dr. Priya Menon'
      : doctorRoleType === 'WORKING'
        ? 'Dr. Elena Chen'
        : 'Dr. Julian Hayes');
  const departmentCode =
    sampleDoc?.departmentCode ?? (targetHosp === 'HOSP-402' ? 'GEN' : 'CARD');

  return {
    targetHosp,
    email: buildDoctorEmailFromName(doctorName, targetHosp),
    password,
    doctorName,
    departmentCode,
  };
}

export function LoginPortal({ onLogin }: LoginPortalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [role, setRole] = useState<UserRole>('RECEPTIONIST');
  const [hospitalId, setHospitalId] = useState('HOSP-701');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [passcode, setPasscode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [hospitals, setHospitals] = useState<LoginHospitalSummary[]>([]);

  // Physician login inputs: typed name + Consulting vs Working choice + Department
  const [doctorName, setDoctorName] = useState('');
  const [doctorRoleType, setDoctorRoleType] = useState<DoctorRoleType>('CONSULTING');
  const [departmentCode, setDepartmentCode] = useState('CARD');

  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchHospitals()
      .then((list) => {
        setHospitals(list);
      })
      .catch(() => {
        // Login form still allows direct typing if list hasn't loaded
      });
  }, []);

  const currentHospital = hospitals.find((h) => h.id.toUpperCase() === hospitalId.trim().toUpperCase());
  const availableDoctors = useMemo(() => currentHospital?.doctors ?? [], [currentHospital]);
  const availableDepartments = useMemo(() => currentHospital?.departments ?? [], [currentHospital]);

  useEffect(() => {
    if (
      availableDepartments.length > 0 &&
      !availableDepartments.some((d) => d.code === departmentCode)
    ) {
      setDepartmentCode(availableDepartments[0].code);
    }
  }, [availableDepartments, departmentCode]);

  const matchedDoctor = useMemo(() => {
    const needle = normalizeDocName(doctorName);
    if (needle.length < 2) return null;
    return (
      availableDoctors.find(
        (d) =>
          normalizeDocName(d.name) === needle ||
          d.name.trim().toLowerCase() === doctorName.trim().toLowerCase(),
      ) ?? null
    );
  }, [availableDoctors, doctorName]);

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleDoctorNameChange = (value: string) => {
    setDoctorName(value);
    clearFieldError('fullName');
    const needle = normalizeDocName(value);
    if (needle.length >= 2) {
      const hit = availableDoctors.find(
        (d) =>
          normalizeDocName(d.name) === needle ||
          d.name.trim().toLowerCase() === value.trim().toLowerCase(),
      );
      if (hit) {
        setDoctorRoleType(hit.roleType);
        setDepartmentCode(hit.departmentCode);
        if (mode === 'login') {
          setEmail(buildDoctorEmailFromName(hit.name, hospitalId));
          clearFieldError('email');
        }
      }
    }
  };

  const demoCreds = useMemo(
    () => getDemoCredentials(hospitalId, role, doctorRoleType, hospitals),
    [hospitalId, role, doctorRoleType, hospitals],
  );

  const handleAutoFill = () => {
    setMode('login');
    setHospitalId(demoCreds.targetHosp);
    setEmail(demoCreds.email);
    setPasscode(demoCreds.password);
    if (role === 'PHYSICIAN' && demoCreds.doctorName) {
      setDoctorName(demoCreds.doctorName);
      if (demoCreds.departmentCode) {
        setDepartmentCode(demoCreds.departmentCode);
      }
    }
    setFieldErrors({});
    setError(null);
  };

  const validateForm = (): Record<string, string> => {
    const nextErrors: Record<string, string> = {};

    if (!hospitalId.trim()) {
      nextErrors.hospitalId = 'Enter a Hospital ID to continue.';
    }

    const emailErr = validateEmail(email);
    if (emailErr) {
      nextErrors.email = emailErr;
    }

    if (mode === 'register') {
      const nameToCheck = role === 'PHYSICIAN' ? doctorName : fullName;
      if (nameToCheck.trim().length < 2) {
        nextErrors.fullName =
          role === 'PHYSICIAN'
            ? 'Enter your physician name (at least 2 characters).'
            : 'Enter your full name (at least 2 characters).';
      }
      const pwErr = validateRegistrationPassword(passcode);
      if (pwErr) {
        nextErrors.password = pwErr;
      }
    } else {
      const pwErr = validateLoginPassword(passcode);
      if (pwErr) {
        nextErrors.password = pwErr;
      }
    }

    return nextErrors;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setError(null);
    const nextErrors = validateForm();
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }
    setFieldErrors({});
    setSubmitting(true);

    const normalizedEmail = normalizeEmail(email);

    try {
      const session =
        mode === 'register'
          ? await registerTerminal({
              hospitalId: hospitalId.trim().toUpperCase(),
              email: normalizedEmail,
              password: passcode,
              role,
              fullName: (role === 'PHYSICIAN' ? doctorName : fullName).trim(),
              doctorRoleType: role === 'PHYSICIAN' ? doctorRoleType : undefined,
              departmentCode: role === 'PHYSICIAN' ? departmentCode : undefined,
            })
          : await loginTerminal({
              hospitalId: hospitalId.trim().toUpperCase(),
              email: normalizedEmail,
              password: passcode,
              role,
              doctorId: role === 'PHYSICIAN' ? matchedDoctor?.id : undefined,
              doctorName: role === 'PHYSICIAN' && doctorName.trim() ? doctorName.trim() : undefined,
              doctorRoleType: role === 'PHYSICIAN' ? doctorRoleType : undefined,
              departmentCode: role === 'PHYSICIAN' ? departmentCode : undefined,
            });
      onLogin(session);
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const meta = ROLE_META[role];
  const switchRole = (r: UserRole) => {
    setRole(r);
    setFieldErrors({});
    setError(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F7F4] text-[#111214]">
      {/* Strict 3-zone top bar */}
      <header className="w-full border-b border-[#E4E2DC] bg-[#F8F7F4]">
        <div className="max-w-[1280px] mx-auto px-6 md:px-10 h-16 flex items-center justify-between gap-8">
          <BrandMark />
          <nav className="hidden md:flex items-center gap-7 text-sm text-[#52545A]" aria-label="Portal roles">
            {(['RECEPTIONIST', 'PHYSICIAN', 'ADMIN'] as UserRole[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => switchRole(r)}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#111214] ${
                  role === r ? 'text-[#111214] font-semibold' : 'font-normal'
                }`}
              >
                {ROLE_META[r].label}
              </button>
            ))}
          </nav>
          <button
            type="button"
            onClick={handleAutoFill}
            className="px-4 py-2 text-xs font-medium text-[#111214] bg-white border border-[#E4E2DC] rounded-lg hover:border-[#CECCC4] transition-colors whitespace-nowrap shrink-0"
          >
            Fill Demo Access
          </button>
        </div>
      </header>

      {/* Main split content */}
      <main className="flex-1 w-full max-w-[1280px] mx-auto px-6 md:px-10 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
        {/* Left editorial overview */}
        <section className="lg:col-span-6 space-y-8">
          <div className="space-y-4">
            <p className="text-xs font-mono text-[#76787E] tracking-wide">
              Clinical operations platform · Multi-hospital tenancy
            </p>
            <h1 className="font-display font-extrabold text-[clamp(2.75rem,5vw,4.25rem)] leading-[1.03] tracking-[-0.03em] text-[#111214] text-balance">
              MedFlow
              <span
                className="inline-block ml-1.5 h-3.5 w-3.5 bg-[#1D4ED8] rounded-[3px] align-baseline"
                aria-hidden="true"
              />
            </h1>
            <p className="text-[20px] sm:text-[23px] leading-[1.38] font-normal text-[#111214] max-w-[36ch] text-balance">
              <span className="text-[#1D4ED8] font-semibold mr-1.5">+</span>
              Separate outpatient consultation and inpatient surgical queues, with AI priority seating.
            </p>
            <p className="text-[15px] leading-[1.65] text-[#52545A] max-w-[54ch]">
              Each department maintains dedicated Consulting Doctors for clinic visits and Working Doctors for
              admissions and surgery. When a queue hits full capacity, higher-priority waitlisted patients
              automatically occupy the first vacant seat the moment a patient is cleared home.
            </p>
          </div>

          <div className="pt-7 border-t border-[#E4E2DC] grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div>
              <p className="text-xs text-[#76787E] mb-1">Queue Architecture</p>
              <p className="font-mono text-[13px] font-medium text-[#111214]">OPD · IPD · Waitlist</p>
            </div>
            <div>
              <p className="text-xs text-[#76787E] mb-1">Physician Tracks</p>
              <p className="font-mono text-[13px] font-medium text-[#111214]">Consulting &amp; Working</p>
            </div>
            <div>
              <p className="text-xs text-[#76787E] mb-1">Priority Engine</p>
              <p className="font-mono text-[13px] font-medium text-[#111214]">Gemini AI Triage</p>
            </div>
          </div>

          {hospitals.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#52545A]">
              <span>Available facilities:</span>
              {hospitals.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    setHospitalId(h.id);
                    setPasscode('');
                    setEmail('');
                    setDoctorName('');
                    setFieldErrors({});
                    setError(null);
                  }}
                  className={`font-mono transition-colors underline-offset-4 whitespace-nowrap shrink-0 ${
                    hospitalId.toUpperCase() === h.id
                      ? 'text-[#1D4ED8] font-semibold underline'
                      : 'text-[#52545A] hover:text-[#111214]'
                  }`}
                >
                  {h.id} ({h.name.split(' ')[0]} {h.name.split(' ')[1]})
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Right sign-in card */}
        <section className="lg:col-span-6 flex lg:justify-end">
          <div className="w-full max-w-[500px] bg-white border border-[#E4E2DC] rounded-2xl p-7 sm:p-8">
            {/* Role tabs */}
            <div className="grid grid-cols-3 border-b border-[#E4E2DC] mb-6" role="tablist" aria-label="Select terminal role">
              {(['RECEPTIONIST', 'PHYSICIAN', 'ADMIN'] as UserRole[]).map((r) => {
                const active = role === r;
                return (
                  <button
                    key={r}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => switchRole(r)}
                    className={`pb-3.5 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'border-[#1D4ED8] text-[#1D4ED8]'
                        : 'border-transparent text-[#52545A] hover:text-[#111214]'
                    }`}
                  >
                    {ROLE_META[r].label}
                  </button>
                );
              })}
            </div>

            <div className="mb-5">
              <h2 className="font-display font-bold text-xl text-[#111214] tracking-tight">
                {mode === 'register' ? `Register ${meta.label}` : meta.title}
              </h2>
              <p className="text-sm text-[#52545A] mt-1 leading-relaxed">{meta.subtitle}</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="hospital-id" className="block text-xs font-semibold text-[#111214] mb-1.5">
                  Hospital ID
                </label>
                <div className="relative">
                  <Building2 className="h-4 w-4 text-[#76787E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="hospital-id"
                    type="text"
                    required
                    value={hospitalId}
                    onChange={(e) => {
                      setHospitalId(e.target.value.toUpperCase());
                      clearFieldError('hospitalId');
                    }}
                    placeholder="e.g. HOSP-701"
                    autoComplete="organization"
                    aria-invalid={Boolean(fieldErrors.hospitalId)}
                    aria-describedby={fieldErrors.hospitalId ? 'hospital-id-error' : undefined}
                    className={`w-full h-11 pl-10 pr-3.5 bg-[#F8F7F4] border rounded-xl font-mono text-sm text-[#111214] placeholder:text-[#76787E] focus:bg-white focus:border-[#1D4ED8] transition-colors ${
                      fieldErrors.hospitalId ? 'border-[#BE123C]' : 'border-[#E4E2DC]'
                    }`}
                  />
                </div>
                {fieldErrors.hospitalId && (
                  <p id="hospital-id-error" role="alert" className="mt-1 text-xs font-medium text-[#BE123C]">
                    {fieldErrors.hospitalId}
                  </p>
                )}
                {currentHospital && (
                  <p className="mt-1 text-xs text-[#76787E]">
                    {currentHospital.name} · {currentHospital.city}
                  </p>
                )}
              </div>

              {mode === 'register' && role !== 'PHYSICIAN' && (
                <div>
                  <label htmlFor="staff-full-name" className="block text-xs font-semibold text-[#111214] mb-1.5">
                    Full Name *
                  </label>
                  <div className="relative">
                    <User className="h-4 w-4 text-[#76787E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="staff-full-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        clearFieldError('fullName');
                      }}
                      placeholder="Enter your full name"
                      autoComplete="name"
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      aria-describedby={fieldErrors.fullName ? 'full-name-error' : undefined}
                      className={`w-full h-11 pl-10 pr-3.5 bg-[#F8F7F4] border rounded-xl text-sm text-[#111214] placeholder:text-[#76787E] focus:bg-white focus:border-[#1D4ED8] transition-colors ${
                        fieldErrors.fullName ? 'border-[#BE123C]' : 'border-[#E4E2DC]'
                      }`}
                    />
                  </div>
                  {fieldErrors.fullName && (
                    <p id="full-name-error" role="alert" className="mt-1 text-xs font-medium text-[#BE123C]">
                      {fieldErrors.fullName}
                    </p>
                  )}
                </div>
              )}

              <div>
                <label htmlFor="login-email" className="block text-xs font-semibold text-[#111214] mb-1.5">
                  Email Address *
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-[#76787E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-email"
                    type="email"
                    inputMode="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      clearFieldError('email');
                    }}
                    placeholder="user@example.com"
                    autoComplete="email"
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                    className={`w-full h-11 pl-10 pr-3.5 bg-[#F8F7F4] border rounded-xl text-sm text-[#111214] placeholder:text-[#76787E] focus:bg-white focus:border-[#1D4ED8] transition-colors ${
                      fieldErrors.email ? 'border-[#BE123C]' : 'border-[#E4E2DC]'
                    }`}
                  />
                </div>
                {fieldErrors.email && (
                  <p id="email-error" role="alert" className="mt-1 text-xs font-medium text-[#BE123C]">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              {role === 'PHYSICIAN' && (
                <div className="space-y-3.5 pt-1">
                  <div>
                    <label htmlFor="physician-name-input" className="block text-xs font-semibold text-[#111214] mb-1.5">
                      Physician Name {mode === 'register' ? '*' : '(Optional quick-lookup)'}
                    </label>
                    <div className="relative">
                      <User className="h-4 w-4 text-[#76787E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="physician-name-input"
                        type="text"
                        list="hospital-physician-suggestions"
                        value={doctorName}
                        onChange={(e) => handleDoctorNameChange(e.target.value)}
                        placeholder="Type your full name (e.g. Dr. Elena Chen)"
                        autoComplete="name"
                        aria-invalid={Boolean(fieldErrors.fullName)}
                        aria-describedby={fieldErrors.fullName ? 'physician-name-error' : undefined}
                        className={`w-full h-11 pl-10 pr-3.5 bg-[#F8F7F4] border rounded-xl text-sm text-[#111214] placeholder:text-[#76787E] focus:bg-white focus:border-[#1D4ED8] transition-colors ${
                          fieldErrors.fullName ? 'border-[#BE123C]' : 'border-[#E4E2DC]'
                        }`}
                      />
                    </div>
                    {fieldErrors.fullName && (
                      <p id="physician-name-error" role="alert" className="mt-1 text-xs font-medium text-[#BE123C]">
                        {fieldErrors.fullName}
                      </p>
                    )}
                    <datalist id="hospital-physician-suggestions">
                      {availableDoctors.map((doc) => (
                        <option
                          key={doc.id}
                          value={doc.name}
                          label={`${doc.departmentCode} · ${getDoctorRoleShortLabel(doc.roleType)}`}
                        />
                      ))}
                    </datalist>
                    {matchedDoctor ? (
                      <div className="mt-2 flex items-center gap-2.5 bg-[#FAF9F6] border border-[#E4E2DC] rounded-lg px-3 py-2">
                        <DoctorAvatar
                          name={matchedDoctor.name}
                          avatarUrl={matchedDoctor.avatarUrl}
                          crop={matchedDoctor.avatarCrop}
                          size="sm"
                        />
                        <div className="min-w-0 text-xs">
                          <p className="font-medium text-[#111214] truncate">
                            {matchedDoctor.name}, {matchedDoctor.credentials}
                          </p>
                          <p className="text-[#76787E] font-mono text-[11px] truncate">
                            Roster match · {matchedDoctor.departmentCode} · {matchedDoctor.yearsExperience} yrs exp
                          </p>
                        </div>
                      </div>
                    ) : (
                      mode === 'register' &&
                      doctorName.trim().length >= 2 && (
                        <p className="mt-1 text-[11px] text-[#52545A]">
                          New physician name — will register as on-duty {doctorRoleType === 'WORKING' ? 'Working' : 'Consulting'} Doctor.
                        </p>
                      )
                    )}
                  </div>

                  {/* Two explicit options: Consulting Doctor vs Working Doctor */}
                  <div>
                    <span className="block text-xs font-semibold text-[#111214] mb-1.5">
                      Doctor Type *
                    </span>
                    <div
                      className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                      role="radiogroup"
                      aria-label="Doctor role type"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={doctorRoleType === 'CONSULTING'}
                        onClick={() => setDoctorRoleType('CONSULTING')}
                        className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors ${
                          doctorRoleType === 'CONSULTING'
                            ? 'border-[#1D4ED8] bg-[#EFF4FF]'
                            : 'border-[#E4E2DC] bg-[#FAF9F6] hover:border-[#CECCC4]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Stethoscope
                            className={`h-3.5 w-3.5 shrink-0 ${
                              doctorRoleType === 'CONSULTING' ? 'text-[#1D4ED8]' : 'text-[#52545A]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="font-display font-semibold text-xs text-[#111214] whitespace-nowrap">
                            Consulting Doctor
                          </span>
                        </div>
                        <p className="text-[11px] text-[#52545A] mt-1 leading-snug">
                          Outpatient clinic visits &amp; consultations
                        </p>
                      </button>

                      <button
                        type="button"
                        role="radio"
                        aria-checked={doctorRoleType === 'WORKING'}
                        onClick={() => setDoctorRoleType('WORKING')}
                        className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors ${
                          doctorRoleType === 'WORKING'
                            ? 'border-[#0F766E] bg-[#F0FDFA]'
                            : 'border-[#E4E2DC] bg-[#FAF9F6] hover:border-[#CECCC4]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Wrench
                            className={`h-3.5 w-3.5 shrink-0 ${
                              doctorRoleType === 'WORKING' ? 'text-[#0F766E]' : 'text-[#52545A]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="font-display font-semibold text-xs text-[#111214] whitespace-nowrap">
                            Working Doctor
                          </span>
                        </div>
                        <p className="text-[11px] text-[#52545A] mt-1 leading-snug">
                          Admissions, operations &amp; surgeries
                        </p>
                      </button>
                    </div>
                  </div>

                  {availableDepartments.length > 0 && (
                    <div>
                      <label htmlFor="physician-dept" className="block text-xs font-semibold text-[#111214] mb-1.5">
                        Department
                      </label>
                      <select
                        id="physician-dept"
                        value={departmentCode}
                        onChange={(e) => setDepartmentCode(e.target.value)}
                        className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-xl text-sm text-[#111214] focus:bg-white focus:border-[#1D4ED8]"
                      >
                        {availableDepartments.map((dept) => (
                          <option key={dept.code} value={dept.code}>
                            {dept.name} ({dept.code})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div>
                <div className="flex items-baseline justify-between gap-2 mb-1.5">
                  <label htmlFor="passcode" className="text-xs font-semibold text-[#111214]">
                    {meta.passcodeLabel} *
                  </label>
                  <span className="text-xs text-[#76787E]">
                    {mode === 'register' ? 'Minimum 8 characters' : meta.passcodeHint}
                  </span>
                </div>
                <div className="relative">
                  <Lock className="h-4 w-4 text-[#76787E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="passcode"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={passcode}
                    onChange={(e) => {
                      setPasscode(e.target.value);
                      clearFieldError('password');
                    }}
                    placeholder={
                      mode === 'register'
                        ? 'Create a password (min 8 characters)'
                        : `Enter ${role === 'ADMIN' ? 'admin' : 'account'} password`
                    }
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                    className={`w-full h-11 pl-10 pr-10 bg-[#F8F7F4] border rounded-xl text-sm text-[#111214] placeholder:text-[#76787E] focus:bg-white focus:border-[#1D4ED8] transition-colors ${
                      fieldErrors.password ? 'border-[#BE123C]' : 'border-[#E4E2DC]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#76787E] hover:text-[#111214] transition-colors p-0.5"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p id="password-error" role="alert" className="mt-1 text-xs font-medium text-[#BE123C]">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              {error && (
                <p role="alert" className="text-xs font-medium text-[#BE123C] bg-[#FFF1F2] border border-[#FECDD3] rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              {/* Demo credentials helper */}
              <div className="flex items-center justify-between gap-3 bg-[#EFF4FF] border border-[#DBE7FE] rounded-xl px-4 py-3">
                <div className="text-xs min-w-0">
                  <p className="font-semibold text-[#111214]">Demo {meta.label} Access</p>
                  <p className="font-mono text-[#52545A] mt-0.5 truncate">
                    {demoCreds.email} · {demoCreds.password}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAutoFill}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-[#111214] rounded-lg hover:bg-[#27292E] transition-colors whitespace-nowrap shrink-0"
                >
                  Auto-Fill Demo
                </button>
              </div>

              <button
                type="submit"
                disabled={submitting}
                aria-busy={submitting}
                className="w-full h-11 inline-flex items-center justify-center gap-2 bg-[#111214] text-white text-sm font-semibold rounded-xl hover:bg-[#27292E] disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <span>
                  {submitting
                    ? mode === 'register'
                      ? 'Creating account...'
                      : 'Signing in...'
                    : mode === 'register'
                      ? `Register & ${meta.cta}`
                      : meta.cta}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode((m) => (m === 'login' ? 'register' : 'login'));
                    setFieldErrors({});
                    setError(null);
                  }}
                  className="text-xs text-[#52545A] hover:text-[#1D4ED8] underline underline-offset-4 transition-colors"
                >
                  {mode === 'login'
                    ? 'New staff or physician? Register an account'
                    : 'Already have an account? Sign in'}
                </button>
              </div>
            </form>
          </div>
        </section>
      </main>

      <footer className="w-full border-t border-[#E4E2DC]">
        <div className="max-w-[1280px] mx-auto px-6 md:px-10 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#76787E]">
          <span>MedFlow · Multi-Tenant Hospital Operations</span>
          <span>Clarity is a clinical standard.</span>
        </div>
      </footer>
    </div>
  );
}

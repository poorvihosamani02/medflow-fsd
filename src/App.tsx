import { useCallback, useEffect, useState } from 'react';
import { LoginPortal } from './components/LoginPortal';
import { ReceptionPortal } from './components/ReceptionPortal';
import { PhysicianPortal } from './components/PhysicianPortal';
import { AdminPortal } from './components/AdminPortal';
import { PatientIntakeModal } from './components/PatientIntakeModal';
import { PatientDetailModal, type PatientModalTab } from './components/PatientDetailModal';
import { DoctorProfileModal } from './components/DoctorProfileModal';
import { DoctorEditorModal } from './components/DoctorEditorModal';
import {
  completePatient,
  convertPatientQueue,
  createDepartment,
  createDoctor,
  createPatient,
  createResource,
  fetchHospitalState,
  loadSampleBatch,
  loginTerminal,
  logoutTerminal,
  requestAiOptimizeQueue,
  requestAiTriage,
  resetDemoData,
  transferPatient,
  updateDepartment,
  updateDoctor,
  updatePatient,
  updateResource,
  type PublicHospitalState,
} from './utils/api';
import type {
  AuthSession,
  Department,
  DoctorProfile,
  HospitalResource,
  InpatientDetails,
  PatientCreateInput,
  PatientRecord,
  PatientStatus,
  PatientVitals,
  QueueType,
} from './types/medflow';

const SESSION_KEY = 'medflow_session_v3';

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(() => {
    try {
      const saved = sessionStorage.getItem(SESSION_KEY);
      const parsed = saved ? (JSON.parse(saved) as AuthSession) : null;
      return parsed?.token ? parsed : null;
    } catch {
      return null;
    }
  });

  const [state, setState] = useState<PublicHospitalState | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Gemini AI queue optimization state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Modals
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [intakeQueueType, setIntakeQueueType] = useState<QueueType>('OUTPATIENT');
  const [intakeDoctorId, setIntakeDoctorId] = useState<string | undefined>(undefined);

  const [activePatientId, setActivePatientId] = useState<string | null>(null);
  const [patientModalTab, setPatientModalTab] = useState<PatientModalTab>('chart');

  const [profileDoctorId, setProfileDoctorId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<DoctorProfile | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Support ?autostart=1 (or ?autostart=physician / ?autostart=admin) for direct terminal launch
  useEffect(() => {
    if (session) return;
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart');
    if (!autostart) return;

    const role =
      autostart === 'physician'
        ? 'PHYSICIAN'
        : autostart === 'admin'
          ? 'ADMIN'
          : 'RECEPTIONIST';

    const demoEmail =
      role === 'ADMIN'
        ? 'admin@stjude.medflow.org'
        : role === 'PHYSICIAN'
          ? 'elena.chen@stjude.medflow.org'
          : 'reception@stjude.medflow.org';

    loginTerminal({
      hospitalId: 'HOSP-701',
      email: demoEmail,
      password: role === 'ADMIN' ? 'admin123' : 'staff123',
      role,
      doctorId: role === 'PHYSICIAN' ? 'doc-chen' : undefined,
      doctorName: role === 'PHYSICIAN' ? 'Dr. Elena Chen' : undefined,
      doctorRoleType: role === 'PHYSICIAN' ? 'WORKING' : undefined,
      departmentCode: role === 'PHYSICIAN' ? 'CARD' : undefined,
    })
      .then((newSession) => {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(newSession));
        setSession(newSession);
      })
      .catch(() => {
        // Fall through to standard login form
      });
  }, [session]);

  const loadState = useCallback(async (activeSession: AuthSession) => {
    setLoading(true);
    setLoadError(null);
    try {
      const next = await fetchHospitalState(activeSession);
      setState(next);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load hospital data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session) {
      loadState(session);
    } else {
      setState(null);
    }
  }, [session, loadState]);

  const handleLogin = (newSession: AuthSession) => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(newSession));
    setAiError(null);
    setSession(newSession);
  };

  const handleSignOut = () => {
    const activeSession = session;
    if (activeSession?.token) {
      void logoutTerminal(activeSession).catch(() => {
        // Ignore network errors while clearing local session
      });
    }
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setState(null);
    setAiError(null);
    setActivePatientId(null);
    setProfileDoctorId(null);
    setIntakeOpen(false);
    setEditorOpen(false);
  };

  const handleCreatePatient = async (input: PatientCreateInput) => {
    if (!session) return;
    const res = await createPatient(session, input);
    setState(res.state);
    const dest = res.waitlisted
      ? 'Priority Waitlist (capacity full)'
      : res.patient.queueType === 'INPATIENT'
        ? 'Inpatient & Surgical queue'
        : 'Outpatient Consultation queue';

    if (res.returningPatient && res.returningMessage) {
      notify(`${res.returningMessage} — ${res.patient.ticketNumber} (${res.patient.mrn}) added to ${dest}.`);
    } else {
      notify(`${res.patient.ticketNumber} (${res.patient.name}) added to ${dest}.`);
    }
  };

  const handleQuickComplete = async (patient: PatientRecord) => {
    if (!session) return;
    try {
      const res = await completePatient(session, patient.id);
      setState(res.state);
      if (res.promotedPatient) {
        notify(
          `${patient.name} sent home. Auto-seated ${res.promotedPatient.name} (${res.promotedPatient.ticketNumber} · ${res.promotedPatient.acuity}) into ${res.promotedPatient.seatLabel ?? 'vacant seat'}.`,
        );
      } else {
        notify(`${patient.ticketNumber} (${patient.name}) marked done and sent home.`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not complete patient visit.');
    }
  };

  const handleStatusChange = async (patient: PatientRecord, nextStatus: PatientStatus) => {
    if (!session) return;
    const res = await updatePatient(session, patient.id, { status: nextStatus });
    setState(res.state);
    if (res.promotedPatient) {
      notify(
        `${patient.name} cleared. Auto-seated ${res.promotedPatient.name} (${res.promotedPatient.ticketNumber}) into vacant seat.`,
      );
    } else {
      notify(`${patient.ticketNumber} (${patient.name}) updated.`);
    }
  };

  const handleUpdatePatient = async (
    id: string,
    patch: Partial<PatientRecord> & { auditAction?: string; auditDetails?: string },
  ) => {
    if (!session) return;
    const res = await updatePatient(session, id, patch);
    setState(res.state);
    if (res.promotedPatient) {
      notify(
        `${res.patient.name} finalized. Auto-seated ${res.promotedPatient.name} (${res.promotedPatient.ticketNumber} · ${res.promotedPatient.acuity}).`,
      );
    } else {
      notify(`Saved updates for ${res.patient.ticketNumber}.`);
    }
  };

  const handleTransferPatient = async (
    id: string,
    payload: { departmentCode: string; assignedDoctorId: string; emergencyOverride?: boolean },
  ) => {
    if (!session) return;
    const res = await transferPatient(session, id, { ...payload, allowWaitlist: true });
    setState(res.state);
    notify(
      `Transferred ${res.patient.name} (${res.patient.ticketNumber})${
        res.waitlisted ? ' to Priority Waitlist' : ''
      }.${res.promotedPatient ? ` Seated ${res.promotedPatient.name} in vacated slot.` : ''}`,
    );
  };

  const handleConvertQueue = async (
    id: string,
    payload: {
      targetType: QueueType;
      inpatientDetails?: InpatientDetails;
      assignedDoctorId?: string;
      note?: string;
      emergencyOverride?: boolean;
    },
  ) => {
    if (!session) return;
    const res = await convertPatientQueue(session, id, { ...payload, allowWaitlist: true });
    setState(res.state);
    notify(
      `${res.patient.name} moved to ${
        payload.targetType === 'INPATIENT' ? 'Inpatient & Surgical' : 'Outpatient Consultation'
      } ${res.waitlisted ? 'Priority Waitlist' : 'queue'} (${res.patient.ticketNumber}).${
        res.promotedPatient ? ` Auto-seated ${res.promotedPatient.name}.` : ''
      }`,
    );
  };

  const handleRequestAiTriage = async (payload: {
    age: number;
    gender: string;
    queueType: QueueType;
    departmentCode: string;
    chiefPresentation: string;
    vitals: PatientVitals;
    allergies?: string;
    plannedProcedure?: string;
  }) => {
    if (!session) throw new Error('Not signed in.');
    const res = await requestAiTriage(session, payload);
    return res.suggestion;
  };

  const handleAiOptimizeQueue = async (scope?: {
    departmentCode?: string;
    queueType?: QueueType | 'ALL';
  }) => {
    if (!session) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await requestAiOptimizeQueue(session, scope);
      setState(res.state);
      notify(
        `Gemini (${res.analysis.model}) scored ${res.rankingsCount} active & waitlisted patients.`,
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to reach Gemini AI queue service.';
      setAiError(message);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveDoctor = async (doctor: Partial<DoctorProfile>, existingId?: string) => {
    if (!session) return;
    if (existingId) {
      const res = await updateDoctor(session, existingId, doctor);
      setState(res.state);
      notify(`Updated profile & history for ${res.doctor.name}.`);
    } else {
      const res = await createDoctor(session, doctor);
      setState(res.state);
      notify(`Added ${res.doctor.name} to physician roster.`);
    }
  };

  const handleCreateDepartment = async (dept: Department) => {
    if (!session) return;
    const res = await createDepartment(session, dept);
    setState(res.state);
    notify(`Created department ${res.department.name}.`);
  };

  const handleUpdateDepartment = async (code: string, patch: Partial<Department>) => {
    if (!session) return;
    const res = await updateDepartment(session, code, patch);
    setState(res.state);
  };

  const handleCreateResource = async (resource: Omit<HospitalResource, 'id'>) => {
    if (!session) return;
    const res = await createResource(session, resource);
    setState(res.state);
    notify(`Added resource: ${res.resource.name}.`);
  };

  const handleUpdateResource = async (id: string, patch: Partial<HospitalResource>) => {
    if (!session) return;
    const res = await updateResource(session, id, patch);
    setState(res.state);
  };

  const handleLoadSampleBatch = async () => {
    if (!session) return;
    const res = await loadSampleBatch(session);
    setState(res.state);
    notify(
      `Added ${res.added} mixed cases${res.waitlisted > 0 ? ` (${res.waitlisted} placed on Priority Waitlist)` : ''}.`,
    );
  };

  const handleResetDemo = async () => {
    if (!session) return;
    const res = await resetDemoData(session);
    setState(res.state);
    setAiError(null);
    notify('Hospital queue and directory reset to seed data.');
  };

  if (!session) {
    return <LoginPortal onLogin={handleLogin} />;
  }

  if (!state) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E4E2DC] rounded-2xl p-8 max-w-md w-full text-center space-y-4">
          {loadError ? (
            <>
              <p className="font-display font-bold text-lg text-[#111214]">Could not load terminal</p>
              <p className="text-sm text-[#52545A]">{loadError}</p>
              <div className="flex justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => loadState(session)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#111214] rounded-lg"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="px-4 py-2 text-xs font-medium text-[#52545A] border border-[#E4E2DC] rounded-lg"
                >
                  Back to Login
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-3" aria-busy={loading}>
              <div className="h-4 w-36 bg-[#ECEAE4] rounded mx-auto" />
              <div className="h-3 w-56 bg-[#F3F2EE] rounded mx-auto" />
              <p className="text-xs text-[#76787E] pt-1">Loading {session.hospitalName}...</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  const activePatient = activePatientId
    ? state.patients.find((p) => p.id === activePatientId) ?? null
    : null;
  const profileDoctor = profileDoctorId
    ? state.doctors.find((d) => d.id === profileDoctorId) ?? null
    : null;

  return (
    <>
      {session.role === 'RECEPTIONIST' && (
        <ReceptionPortal
          session={session}
          state={state}
          aiLoading={aiLoading}
          aiError={aiError}
          onClearAiError={() => setAiError(null)}
          onAiOptimizeQueue={handleAiOptimizeQueue}
          onRefresh={() => loadState(session)}
          onSignOut={handleSignOut}
          onOpenIntake={(qt, docId) => {
            setIntakeQueueType(qt);
            setIntakeDoctorId(docId);
            setIntakeOpen(true);
          }}
          onStatusChange={handleStatusChange}
          onQuickComplete={handleQuickComplete}
          onOpenPatient={(p, tab = 'chart') => {
            setActivePatientId(p.id);
            setPatientModalTab(tab);
          }}
          onViewDoctor={(doc) => setProfileDoctorId(doc.id)}
        />
      )}

      {session.role === 'PHYSICIAN' && (
        <PhysicianPortal
          session={session}
          state={state}
          aiLoading={aiLoading}
          aiError={aiError}
          onClearAiError={() => setAiError(null)}
          onAiOptimizeQueue={handleAiOptimizeQueue}
          onRefresh={() => loadState(session)}
          onSignOut={handleSignOut}
          onStatusChange={handleStatusChange}
          onQuickComplete={handleQuickComplete}
          onOpenPatient={(p, tab = 'chart') => {
            setActivePatientId(p.id);
            setPatientModalTab(tab);
          }}
          onViewDoctor={(doc) => setProfileDoctorId(doc.id)}
        />
      )}

      {session.role === 'ADMIN' && (
        <AdminPortal
          session={session}
          state={state}
          aiLoading={aiLoading}
          aiError={aiError}
          onClearAiError={() => setAiError(null)}
          onAiOptimizeQueue={handleAiOptimizeQueue}
          onSignOut={handleSignOut}
          onViewDoctor={(doc) => setProfileDoctorId(doc.id)}
          onEditDoctor={(doc) => {
            setEditingDoctor(doc);
            setEditorOpen(true);
          }}
          onAddDoctor={() => {
            setEditingDoctor(null);
            setEditorOpen(true);
          }}
          onOpenPatient={(p, tab = 'chart') => {
            setActivePatientId(p.id);
            setPatientModalTab(tab);
          }}
          onCreateDepartment={handleCreateDepartment}
          onUpdateDepartment={handleUpdateDepartment}
          onCreateResource={handleCreateResource}
          onUpdateResource={handleUpdateResource}
          onLoadSampleBatch={handleLoadSampleBatch}
          onResetDemo={handleResetDemo}
        />
      )}

      <PatientIntakeModal
        open={intakeOpen}
        defaultQueueType={intakeQueueType}
        defaultDoctorId={intakeDoctorId}
        departments={state.departments}
        doctors={state.doctors}
        patients={state.patients}
        onClose={() => setIntakeOpen(false)}
        onSubmit={handleCreatePatient}
        onInspectDoctor={(doc) => setProfileDoctorId(doc.id)}
        onRequestAiTriage={handleRequestAiTriage}
      />

      <PatientDetailModal
        patient={activePatient}
        initialTab={patientModalTab}
        departments={state.departments}
        doctors={state.doctors}
        onClose={() => setActivePatientId(null)}
        onUpdate={handleUpdatePatient}
        onTransfer={handleTransferPatient}
        onConvertQueue={handleConvertQueue}
        onInspectDoctor={(doc) => setProfileDoctorId(doc.id)}
      />

      <DoctorProfileModal
        doctor={profileDoctor}
        departments={state.departments}
        patients={state.patients}
        onClose={() => setProfileDoctorId(null)}
        onAssignPatient={
          session.role === 'RECEPTIONIST'
            ? (doc, qt) => {
                setIntakeQueueType(qt);
                setIntakeDoctorId(doc.id);
                setIntakeOpen(true);
              }
            : undefined
        }
        onEditDoctor={
          session.role === 'ADMIN'
            ? (doc) => {
                setEditingDoctor(doc);
                setEditorOpen(true);
              }
            : undefined
        }
      />

      <DoctorEditorModal
        open={editorOpen}
        doctor={editingDoctor}
        departments={state.departments}
        onClose={() => setEditorOpen(false)}
        onSave={handleSaveDoctor}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="app-toast"
          className="fixed top-20 right-5 z-[60] flex items-start gap-3 bg-[#111214] text-white text-xs font-medium px-4 py-3 rounded-xl shadow-lg max-w-md leading-relaxed"
        >
          <span className="flex-1">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-white/70 hover:text-white leading-none px-0.5 text-sm shrink-0"
          >
            ×
          </button>
        </div>
      )}
    </>
  );
}

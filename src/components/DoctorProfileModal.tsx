import { Award, Briefcase, GraduationCap, Pencil, Plus, X } from 'lucide-react';
import { DoctorAvatar } from './DoctorAvatar';
import { getDoctorRoleLabel, isActiveStatus, sortDoctorExperience } from '../utils/queueLogic';
import type { Department, DoctorProfile, PatientRecord, QueueType } from '../types/medflow';

interface DoctorProfileModalProps {
  doctor: DoctorProfile | null;
  departments: Department[];
  patients: PatientRecord[];
  onClose: () => void;
  onAssignPatient?: (doctor: DoctorProfile, queueType: QueueType) => void;
  onEditDoctor?: (doctor: DoctorProfile) => void;
}

export function DoctorProfileModal({
  doctor,
  departments,
  patients,
  onClose,
  onAssignPatient,
  onEditDoctor,
}: DoctorProfileModalProps) {
  if (!doctor) return null;

  const dept = departments.find((d) => d.code === doctor.departmentCode);
  const sortedHistory = sortDoctorExperience(doctor.experienceHistory);
  const sortedQuals = [...doctor.qualifications].sort((a, b) => b.year - a.year);

  const activePatients = patients.filter(
    (p) => p.assignedDoctorId === doctor.id && isActiveStatus(p.status),
  );
  const opdLoad = activePatients.filter((p) => p.queueType === 'OUTPATIENT').length;
  const ipdLoad = activePatients.filter((p) => p.queueType === 'INPATIENT').length;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111214]/45 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doctor-profile-title"
    >
      <div className="bg-white border border-[#E4E2DC] rounded-2xl w-full max-w-[820px] max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 sm:px-8 py-5 border-b border-[#E4E2DC] flex items-start justify-between gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 min-w-0">
            <DoctorAvatar
              name={doctor.name}
              avatarUrl={doctor.avatarUrl}
              crop={doctor.avatarCrop}
              size="xl"
            />
            <div className="min-w-0">
              <p className="font-mono text-xs text-[#76787E]">
                <span
                  className={
                    doctor.roleType === 'WORKING'
                      ? 'text-[#0F766E] font-semibold'
                      : 'text-[#1D4ED8] font-semibold'
                  }
                >
                  {getDoctorRoleLabel(doctor.roleType)}
                </span>
                {' · '}
                {dept?.name ?? doctor.departmentCode} · License {doctor.licenseNumber}
              </p>
              <h2
                id="doctor-profile-title"
                className="font-display font-bold text-2xl text-[#111214] tracking-tight mt-0.5"
              >
                {doctor.name}
                <span className="ml-2 font-normal text-base text-[#52545A]">{doctor.credentials}</span>
              </h2>
              <p className="text-sm text-[#35373C] mt-0.5">{doctor.title}</p>
              <p className="text-xs text-[#76787E] mt-1.5">
                {doctor.officeRoom} · Languages: {doctor.languages.join(', ')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close doctor profile"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#52545A] hover:text-[#111214] hover:bg-[#F3F2EE] shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-6 sm:px-8 py-5 space-y-6">
          {/* Quantitative credential strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-[#ECEAE4]">
            <div>
              <p className="text-xs text-[#76787E]">Clinical Experience</p>
              <p className="font-display font-bold text-2xl text-[#111214] tabular-nums mt-0.5">
                {doctor.yearsExperience} yrs
              </p>
            </div>
            <div>
              <p className="text-xs text-[#76787E]">Procedures Logged</p>
              <p className="font-display font-bold text-2xl text-[#111214] tabular-nums mt-0.5">
                {doctor.proceduresPerformed.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#76787E]">Publications</p>
              <p className="font-display font-bold text-2xl text-[#111214] tabular-nums mt-0.5">
                {doctor.publicationsCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#76787E]">Active Queue Load</p>
              <p className="font-mono font-semibold text-sm tabular-nums mt-2">
                <span className="text-[#1D4ED8]">{opdLoad} OPD</span>
                <span className="text-[#CECCC4] mx-1.5">/</span>
                <span className="text-[#0F766E]">{ipdLoad} IPD</span>
              </p>
            </div>
          </div>

          {/* Bio & Schedule */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="md:col-span-7 space-y-2">
              <h3 className="font-display font-semibold text-sm text-[#111214]">Clinical Biography</h3>
              <p className="text-sm text-[#35373C] leading-relaxed">{doctor.bio}</p>
            </div>
            <div className="md:col-span-5 bg-[#FAF9F6] border border-[#E4E2DC] rounded-xl p-4 space-y-2.5 text-xs">
              <div>
                <p className="text-[#76787E] font-medium">Outpatient Consultation Hours</p>
                <p className="text-[#111214] font-mono mt-0.5">{doctor.consultationHours}</p>
              </div>
              <div className="pt-2 border-t border-[#ECEAE4]">
                <p className="text-[#76787E] font-medium">Inpatient &amp; Surgical Schedule</p>
                <p className="text-[#111214] font-mono mt-0.5">{doctor.surgicalDays}</p>
              </div>
            </div>
          </div>

          {/* Previous Experience & Hospital History */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-[#ECEAE4]">
              <Briefcase className="h-4 w-4 text-[#52545A]" aria-hidden="true" />
              <h3 className="font-display font-bold text-base text-[#111214]">
                Previous Experience &amp; Hospital History
              </h3>
              <span className="font-mono text-xs text-[#76787E] tabular-nums ml-auto">
                {sortedHistory.length} {sortedHistory.length === 1 ? 'appointment' : 'appointments'}
              </span>
            </div>

            {sortedHistory.length === 0 ? (
              <p className="text-sm text-[#76787E]">No prior hospital appointments recorded yet.</p>
            ) : (
              <ol className="space-y-5">
                {sortedHistory.map((item) => (
                  <li
                    key={item.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-5 pb-5 border-b border-[#F2F0EB] last:border-b-0 last:pb-0"
                  >
                    <div className="sm:col-span-3 font-mono text-xs tabular-nums text-[#52545A]">
                      <p className="font-semibold text-[#111214]">
                        {item.startYear} — {item.endYear === null ? 'Present' : item.endYear}
                      </p>
                      <p className="text-[#76787E] mt-0.5">{item.location}</p>
                    </div>
                    <div className="sm:col-span-9 space-y-1">
                      <p className="font-display font-semibold text-sm text-[#111214]">{item.role}</p>
                      <p className="text-xs font-medium text-[#1D4ED8]">
                        {item.institution}
                        {item.department ? ` · ${item.department}` : ''}
                      </p>
                      <p className="text-[13px] text-[#35373C] leading-relaxed pt-0.5">{item.summary}</p>
                      {item.notableOutcome && (
                        <p className="text-xs text-[#0F766E] pt-0.5">
                          Outcome: {item.notableOutcome}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {/* Education & Qualifications */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-[#ECEAE4]">
              <GraduationCap className="h-4 w-4 text-[#52545A]" aria-hidden="true" />
              <h3 className="font-display font-bold text-base text-[#111214]">
                Education &amp; Academic Qualifications
              </h3>
            </div>
            <ul className="divide-y divide-[#F2F0EB]">
              {sortedQuals.map((q) => (
                <li key={q.id} className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                  <div>
                    <p className="text-sm font-semibold text-[#111214]">
                      {q.degree} · {q.field}
                    </p>
                    <p className="text-xs text-[#52545A]">
                      {q.institution}
                      {q.honors ? ` — ${q.honors}` : ''}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[#76787E] tabular-nums shrink-0">
                    Class of {q.year}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* Board Certifications & Clinical Focus */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 pb-2 border-b border-[#ECEAE4]">
                <Award className="h-4 w-4 text-[#52545A]" aria-hidden="true" />
                <h3 className="font-display font-semibold text-sm text-[#111214]">Board Certifications</h3>
              </div>
              {doctor.boardCertifications.length === 0 ? (
                <p className="text-xs text-[#76787E]">No certifications listed.</p>
              ) : (
                <ul className="space-y-1.5 text-xs text-[#35373C]">
                  {doctor.boardCertifications.map((cert, i) => (
                    <li key={i} className="leading-relaxed">
                      {cert}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="pb-2 border-b border-[#ECEAE4]">
                <h3 className="font-display font-semibold text-sm text-[#111214]">
                  Key Procedures &amp; Specialties
                </h3>
              </div>
              {doctor.specialties.length === 0 ? (
                <p className="text-xs text-[#76787E]">General specialty coverage.</p>
              ) : (
                <ul className="space-y-1.5 text-xs text-[#35373C]">
                  {doctor.specialties.map((spec, i) => (
                    <li key={i} className="leading-relaxed">
                      {spec}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>

        {/* Footer actions */}
        <div className="px-6 sm:px-8 py-4 border-t border-[#E4E2DC] bg-[#FAF9F6] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {onAssignPatient && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAssignPatient(doctor, 'OUTPATIENT');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Book Outpatient Consult</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAssignPatient(doctor, 'INPATIENT');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] transition-colors whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Admit Inpatient / Surgery</span>
                </button>
              </>
            )}
            {onEditDoctor && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditDoctor(doctor);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#111214] rounded-lg hover:bg-[#27292E] transition-colors whitespace-nowrap"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit History &amp; Qualifications</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#111214] bg-white border border-[#E4E2DC] rounded-lg hover:border-[#CECCC4] transition-colors ml-auto"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { ArrowUpRight, Pencil, Plus, Search } from 'lucide-react';
import { DoctorAvatar } from './DoctorAvatar';
import { getDoctorRoleShortLabel, isActiveStatus, sortDoctorExperience } from '../utils/queueLogic';
import type { Department, DoctorProfile, DoctorRoleType, PatientRecord, QueueType } from '../types/medflow';

interface DoctorDirectoryViewProps {
  doctors: DoctorProfile[];
  departments: Department[];
  patients: PatientRecord[];
  title?: string;
  subtitle?: string;
  onViewProfile: (doctor: DoctorProfile) => void;
  onAssignPatient?: (doctor: DoctorProfile, queueType: QueueType) => void;
  onEditDoctor?: (doctor: DoctorProfile) => void;
  onAddDoctor?: () => void;
}

export function DoctorDirectoryView({
  doctors,
  departments,
  patients,
  title = 'Physicians & Clinical History',
  subtitle = 'Verified qualifications, board certifications, prior hospital appointments, and live OPD/IPD load.',
  onViewProfile,
  onAssignPatient,
  onEditDoctor,
  onAddDoctor,
}: DoctorDirectoryViewProps) {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState<DoctorRoleType | 'ALL'>('ALL');

  const deptNames = useMemo(
    () => Object.fromEntries(departments.map((d) => [d.code, d.name])),
    [departments],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return doctors.filter((d) => {
      if (deptFilter !== 'ALL' && d.departmentCode !== deptFilter) return false;
      if (roleFilter !== 'ALL' && d.roleType !== roleFilter) return false;
      if (!q) return true;
      const quals = d.qualifications.map((x) => `${x.degree} ${x.field} ${x.institution}`).join(' ');
      const hist = d.experienceHistory.map((x) => `${x.role} ${x.institution} ${x.location}`).join(' ');
      const haystack = `${d.name} ${d.credentials} ${d.title} ${d.roleType} ${d.specialties.join(' ')} ${quals} ${hist}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [doctors, deptFilter, roleFilter, search]);

  const consultingCount = useMemo(
    () => doctors.filter((d) => d.roleType === 'CONSULTING').length,
    [doctors],
  );
  const workingCount = doctors.length - consultingCount;

  return (
    <section className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-[28px] tracking-tight text-[#111214]">
            {title}
            <span className="inline-block ml-1 h-2 w-2 bg-[#1D4ED8] rounded-[2px] align-baseline" aria-hidden="true" />
          </h1>
          <p className="text-sm text-[#52545A] mt-1">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-1 bg-[#ECEAE4] rounded-lg" role="tablist" aria-label="Filter by doctor track">
            {[
              { id: 'ALL' as const, label: `All (${doctors.length})` },
              { id: 'CONSULTING' as const, label: `Consulting (${consultingCount})` },
              { id: 'WORKING' as const, label: `Working (${workingCount})` },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={roleFilter === opt.id}
                onClick={() => setRoleFilter(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  roleFilter === opt.id ? 'bg-white text-[#111214]' : 'text-[#52545A] hover:text-[#111214]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-52">
            <Search className="h-3.5 w-3.5 text-[#76787E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, degree, hospital..."
              aria-label="Search physicians"
              className="w-full h-9 pl-8.5 pr-3 bg-white border border-[#E4E2DC] rounded-lg text-xs text-[#111214] placeholder:text-[#76787E] focus:border-[#1D4ED8]"
            />
          </div>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter physicians by department"
            className="h-9 px-3 bg-white border border-[#E4E2DC] rounded-lg text-xs text-[#111214]"
          >
            <option value="ALL">All Departments</option>
            {departments.map((d) => (
              <option key={d.code} value={d.code}>
                {d.name}
              </option>
            ))}
          </select>
          {onAddDoctor && (
            <button
              type="button"
              onClick={onAddDoctor}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#111214] rounded-lg hover:bg-[#27292E] transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Physician</span>
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E4E2DC] rounded-xl px-6 py-12 text-center">
          <p className="font-display font-semibold text-base text-[#111214]">No matching physicians found</p>
          <p className="text-sm text-[#76787E] mt-1">
            Try clearing your search or switching the department filter.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5" data-testid="doctor-directory-grid">
          {filtered.map((doc) => {
            const history = sortDoctorExperience(doc.experienceHistory);
            const prevHospital = history.find((h) => h.endYear !== null) ?? history[0];
            const topQual = [...doc.qualifications].sort((a, b) => b.year - a.year)[0];
            const active = patients.filter((p) => p.assignedDoctorId === doc.id && isActiveStatus(p.status));
            const opdCount = active.filter((p) => p.queueType === 'OUTPATIENT').length;
            const ipdCount = active.filter((p) => p.queueType === 'INPATIENT').length;

            return (
              <article
                key={doc.id}
                className="bg-white border border-[#E4E2DC] rounded-2xl p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-4">
                  <div className="flex items-start gap-4">
                    <DoctorAvatar
                      name={doc.name}
                      avatarUrl={doc.avatarUrl}
                      crop={doc.avatarCrop}
                      size="lg"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-mono text-[#76787E] truncate">
                        <span
                          className={
                            doc.roleType === 'WORKING'
                              ? 'text-[#0F766E] font-semibold'
                              : 'text-[#1D4ED8] font-semibold'
                          }
                        >
                          {getDoctorRoleShortLabel(doc.roleType)}
                        </span>
                        <span className="text-[#CECCC4] mx-1.5">·</span>
                        {deptNames[doc.departmentCode] ?? doc.departmentCode} · {doc.yearsExperience} yrs
                      </p>
                      <h2 className="font-display font-bold text-lg text-[#111214] leading-snug mt-0.5">
                        {doc.name}
                        <span className="ml-1.5 font-normal text-sm text-[#52545A]">{doc.credentials}</span>
                      </h2>
                      <p className="text-xs text-[#35373C] mt-0.5">{doc.title}</p>
                    </div>
                  </div>

                  <p className="text-[13px] text-[#52545A] leading-relaxed line-clamp-2">{doc.bio}</p>

                  {/* Structured unboxed credential metadata */}
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 pt-4 border-t border-[#F0EFEA] text-xs">
                    <div>
                      <dt className="text-[#76787E]">Primary Qualification</dt>
                      <dd className="text-[#111214] font-medium mt-0.5">
                        {topQual ? `${topQual.degree} · ${topQual.institution} (${topQual.year})` : doc.credentials}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#76787E]">Previous Experience</dt>
                      <dd className="text-[#111214] font-medium mt-0.5">
                        {prevHospital
                          ? `${prevHospital.role} at ${prevHospital.institution} (${prevHospital.startYear}–${prevHospital.endYear ?? 'Present'})`
                          : 'No prior appointments listed'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#76787E]">Focus Areas</dt>
                      <dd className="text-[#35373C] mt-0.5 truncate">
                        {doc.specialties.slice(0, 2).join(' · ') || 'General specialty care'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#76787E]">Active Queue &amp; Volume</dt>
                      <dd className="font-mono tabular-nums mt-0.5">
                        <span className="text-[#1D4ED8] font-medium">{opdCount} OPD</span>
                        <span className="text-[#CECCC4] mx-1.5">/</span>
                        <span className="text-[#0F766E] font-medium">{ipdCount} IPD</span>
                        <span className="text-[#CECCC4] mx-1.5">·</span>
                        <span className="text-[#52545A]">{doc.proceduresPerformed.toLocaleString()} cases</span>
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="pt-4 border-t border-[#ECEAE4] flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onViewProfile(doc)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111214] hover:text-[#1D4ED8] transition-colors whitespace-nowrap"
                  >
                    <span>View Full History ({doc.experienceHistory.length} roles · {doc.qualifications.length} degrees)</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    {onAssignPatient && (
                      <>
                        <button
                          type="button"
                          onClick={() => onAssignPatient(doc, 'OUTPATIENT')}
                          className="px-2.5 py-1.5 text-xs font-medium text-[#1D4ED8] bg-[#EFF4FF] rounded-lg hover:bg-[#DBE7FE] transition-colors whitespace-nowrap"
                        >
                          + OPD
                        </button>
                        <button
                          type="button"
                          onClick={() => onAssignPatient(doc, 'INPATIENT')}
                          className="px-2.5 py-1.5 text-xs font-medium text-[#0F766E] bg-[#F0FDFA] rounded-lg hover:bg-[#CCFBF1] transition-colors whitespace-nowrap"
                        >
                          + IPD
                        </button>
                      </>
                    )}
                    {onEditDoctor && (
                      <button
                        type="button"
                        onClick={() => onEditDoctor(doc)}
                        aria-label={`Edit ${doc.name}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#111214] bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg hover:border-[#CECCC4] transition-colors whitespace-nowrap"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

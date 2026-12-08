import { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { computeDoctorTotalYears, validateDoctorInput } from '../utils/queueLogic';
import type {
  Department,
  DoctorExperienceItem,
  DoctorProfile,
  DoctorQualification,
  DoctorRoleType,
  ValidationErrors,
} from '../types/medflow';

interface DoctorEditorModalProps {
  open: boolean;
  doctor: DoctorProfile | null; // null = create mode
  departments: Department[];
  onClose: () => void;
  onSave: (doctor: Partial<DoctorProfile>, existingId?: string) => Promise<void>;
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

export function DoctorEditorModal({
  open,
  doctor,
  departments,
  onClose,
  onSave,
}: DoctorEditorModalProps) {
  const [name, setName] = useState('');
  const [credentials, setCredentials] = useState('MD');
  const [title, setTitle] = useState('');
  const [roleType, setRoleType] = useState<DoctorRoleType>('CONSULTING');
  const [departmentCode, setDepartmentCode] = useState(departments[0]?.code ?? 'CARD');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [yearsExperience, setYearsExperience] = useState('10');
  const [proceduresPerformed, setProceduresPerformed] = useState('0');
  const [publicationsCount, setPublicationsCount] = useState('0');
  const [officeRoom, setOfficeRoom] = useState('');
  const [consultationHours, setConsultationHours] = useState('Mon–Fri · 09:00–13:00');
  const [surgicalDays, setSurgicalDays] = useState('Tue, Thu · 13:30–17:30');
  const [bio, setBio] = useState('');
  const [languagesText, setLanguagesText] = useState('English');
  const [certsText, setCertsText] = useState('');
  const [specialtiesText, setSpecialtiesText] = useState('');
  const [qualifications, setQualifications] = useState<DoctorQualification[]>([]);
  const [experienceHistory, setExperienceHistory] = useState<DoctorExperienceItem[]>([]);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setServerError(null);
    if (doctor) {
      setName(doctor.name);
      setCredentials(doctor.credentials);
      setTitle(doctor.title);
      setRoleType(doctor.roleType ?? 'CONSULTING');
      setDepartmentCode(doctor.departmentCode);
      setLicenseNumber(doctor.licenseNumber);
      setYearsExperience(String(doctor.yearsExperience));
      setProceduresPerformed(String(doctor.proceduresPerformed));
      setPublicationsCount(String(doctor.publicationsCount));
      setOfficeRoom(doctor.officeRoom);
      setConsultationHours(doctor.consultationHours);
      setSurgicalDays(doctor.surgicalDays);
      setBio(doctor.bio);
      setLanguagesText(doctor.languages.join(', '));
      setCertsText(doctor.boardCertifications.join('\n'));
      setSpecialtiesText(doctor.specialties.join('\n'));
      setQualifications(doctor.qualifications.map((q) => ({ ...q })));
      setExperienceHistory(doctor.experienceHistory.map((h) => ({ ...h })));
    } else {
      setName('');
      setCredentials('MD');
      setTitle('Consulting Physician');
      setRoleType('CONSULTING');
      setDepartmentCode(departments[0]?.code ?? 'CARD');
      setLicenseNumber('IL-MED-');
      setYearsExperience('8');
      setProceduresPerformed('250');
      setPublicationsCount('4');
      setOfficeRoom('Suite 210');
      setConsultationHours('Mon–Fri · 09:00–13:00');
      setSurgicalDays('Tue, Thu · 13:30–17:30');
      setBio('');
      setLanguagesText('English');
      setCertsText('');
      setSpecialtiesText('');
      setQualifications([
        { id: uid('q'), degree: 'MD', field: 'Doctor of Medicine', institution: '', year: 2016 },
      ]);
      setExperienceHistory([
        {
          id: uid('e'),
          role: 'Attending Physician',
          department: '',
          institution: 'St. Jude Regional Medical Center',
          location: 'Chicago, IL',
          startYear: 2022,
          endYear: null,
          summary: '',
        },
      ]);
    }
  }, [open, doctor, departments]);

  if (!open) return null;

  const autoYears = computeDoctorTotalYears(experienceHistory, 2026, Number(yearsExperience) || 0);

  const addQualification = () => {
    setQualifications((prev) => [
      ...prev,
      { id: uid('q'), degree: 'Fellowship', field: '', institution: '', year: 2020 },
    ]);
  };

  const addExperience = () => {
    setExperienceHistory((prev) => [
      ...prev,
      {
        id: uid('e'),
        role: '',
        department: '',
        institution: '',
        location: '',
        startYear: 2016,
        endYear: 2021,
        summary: '',
      },
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);

    const cleanedQuals = qualifications.filter((q) => q.degree.trim() && q.institution.trim());
    const cleanedHistory = experienceHistory.filter((h) => h.role.trim() && h.institution.trim());

    const payload: Partial<DoctorProfile> = {
      name,
      credentials,
      title,
      roleType,
      acceptsOutpatient: roleType === 'CONSULTING',
      acceptsInpatient: roleType === 'WORKING',
      departmentCode,
      licenseNumber,
      avatarUrl: doctor?.avatarUrl ?? '',
      avatarCrop: doctor?.avatarCrop,
      yearsExperience: Number(yearsExperience) || autoYears || 1,
      proceduresPerformed: Number(proceduresPerformed) || 0,
      publicationsCount: Number(publicationsCount) || 0,
      officeRoom: officeRoom.trim() || 'Main Medical Wing',
      consultationHours,
      surgicalDays,
      bio,
      languages: languagesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      boardCertifications: certsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      specialties: specialtiesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      qualifications: cleanedQuals,
      experienceHistory: cleanedHistory,
    };

    const validation = validateDoctorInput(payload);
    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      await onSave(payload, doctor?.id);
      onClose();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to save physician profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111214]/45 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doctor-editor-title"
    >
      <div className="bg-white border border-[#E4E2DC] rounded-2xl w-full max-w-[800px] max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-5 border-b border-[#E4E2DC] flex items-center justify-between gap-4">
          <div>
            <h2 id="doctor-editor-title" className="font-display font-bold text-lg text-[#111214]">
              {doctor ? `Edit Profile · ${doctor.name}` : 'Add New Physician'}
            </h2>
            <p className="text-xs text-[#52545A] mt-0.5">
              Maintain degrees, board certifications, and prior hospital experience displayed across terminals.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close physician editor"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#52545A] hover:text-[#111214] hover:bg-[#F3F2EE]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-6" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-5">
              <label htmlFor="doc-name" className="block text-xs font-semibold text-[#111214] mb-1">Full Name *</label>
              <input id="doc-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Dr. Maya Lin" className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm" />
              {errors.name && <p className="text-xs text-[#BE123C] mt-1">{errors.name}</p>}
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="doc-cred" className="block text-xs font-semibold text-[#111214] mb-1">Credentials *</label>
              <input id="doc-cred" type="text" value={credentials} onChange={(e) => setCredentials(e.target.value)} placeholder="MD, FACS" className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm" />
              {errors.credentials && <p className="text-xs text-[#BE123C] mt-1">{errors.credentials}</p>}
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="doc-dept" className="block text-xs font-semibold text-[#111214] mb-1">Department *</label>
              <select id="doc-dept" value={departmentCode} onChange={(e) => setDepartmentCode(e.target.value)} className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm">
                {departments.map((d) => (
                  <option key={d.code} value={d.code}>{d.name}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="doc-role-type" className="block text-xs font-semibold text-[#111214] mb-1">Doctor Track *</label>
              <select
                id="doc-role-type"
                value={roleType}
                onChange={(e) => setRoleType(e.target.value as DoctorRoleType)}
                className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm"
              >
                <option value="CONSULTING">Consulting Doctor (OPD)</option>
                <option value="WORKING">Working Doctor (Admit / Surgery)</option>
              </select>
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="doc-title" className="block text-xs font-semibold text-[#111214] mb-1">Clinical Title *</label>
              <input id="doc-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm" />
              {errors.title && <p className="text-xs text-[#BE123C] mt-1">{errors.title}</p>}
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="doc-lic" className="block text-xs font-semibold text-[#111214] mb-1">License # *</label>
              <input id="doc-lic" type="text" value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs" />
              {errors.licenseNumber && <p className="text-xs text-[#BE123C] mt-1">{errors.licenseNumber}</p>}
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="doc-yrs" className="block text-xs font-semibold text-[#111214] mb-1">
                Yrs ({autoYears})
              </label>
              <input id="doc-yrs" type="number" min={0} max={70} value={yearsExperience} onChange={(e) => setYearsExperience(e.target.value)} className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-sm" />
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="doc-proc" className="block text-xs font-semibold text-[#111214] mb-1">Procedures Logged</label>
              <input id="doc-proc" type="number" min={0} value={proceduresPerformed} onChange={(e) => setProceduresPerformed(e.target.value)} className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs" />
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="doc-pubs" className="block text-xs font-semibold text-[#111214] mb-1">Publications</label>
              <input id="doc-pubs" type="number" min={0} value={publicationsCount} onChange={(e) => setPublicationsCount(e.target.value)} className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs" />
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="doc-lang" className="block text-xs font-semibold text-[#111214] mb-1">Languages (comma-sep)</label>
              <input id="doc-lang" type="text" value={languagesText} onChange={(e) => setLanguagesText(e.target.value)} className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-xs" />
            </div>
            <div className="sm:col-span-12">
              <label htmlFor="doc-bio" className="block text-xs font-semibold text-[#111214] mb-1">Clinical Biography *</label>
              <textarea id="doc-bio" rows={2} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm" />
              {errors.bio && <p className="text-xs text-[#BE123C] mt-1">{errors.bio}</p>}
            </div>
          </div>

          {/* Education & Qualifications editor */}
          <div className="pt-4 border-t border-[#ECEAE4] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm text-[#111214]">
                Education &amp; Academic Qualifications *
              </h3>
              <button
                type="button"
                onClick={addQualification}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Qualification</span>
              </button>
            </div>
            {errors.qualifications && <p className="text-xs text-[#BE123C]">{errors.qualifications}</p>}
            <div className="space-y-2.5">
              {qualifications.map((q, idx) => (
                <div key={q.id} className="grid grid-cols-12 gap-2 items-center bg-[#FAF9F6] border border-[#E4E2DC] rounded-lg p-2.5">
                  <input
                    type="text"
                    placeholder="Degree (MD)"
                    aria-label={`Qualification ${idx + 1} degree`}
                    value={q.degree}
                    onChange={(e) =>
                      setQualifications((prev) =>
                        prev.map((item) => (item.id === q.id ? { ...item, degree: e.target.value } : item)),
                      )
                    }
                    className="col-span-3 h-8 px-2.5 bg-white border border-[#E4E2DC] rounded text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Field of study"
                    aria-label={`Qualification ${idx + 1} field`}
                    value={q.field}
                    onChange={(e) =>
                      setQualifications((prev) =>
                        prev.map((item) => (item.id === q.id ? { ...item, field: e.target.value } : item)),
                      )
                    }
                    className="col-span-3 h-8 px-2.5 bg-white border border-[#E4E2DC] rounded text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Institution / University"
                    aria-label={`Qualification ${idx + 1} institution`}
                    value={q.institution}
                    onChange={(e) =>
                      setQualifications((prev) =>
                        prev.map((item) => (item.id === q.id ? { ...item, institution: e.target.value } : item)),
                      )
                    }
                    className="col-span-4 h-8 px-2.5 bg-white border border-[#E4E2DC] rounded text-xs"
                  />
                  <input
                    type="number"
                    placeholder="Year"
                    aria-label={`Qualification ${idx + 1} year`}
                    value={q.year}
                    onChange={(e) =>
                      setQualifications((prev) =>
                        prev.map((item) => (item.id === q.id ? { ...item, year: Number(e.target.value) } : item)),
                      )
                    }
                    className="col-span-1 h-8 px-1.5 bg-white border border-[#E4E2DC] rounded font-mono text-xs text-center"
                  />
                  <button
                    type="button"
                    aria-label={`Remove qualification ${idx + 1}`}
                    onClick={() => setQualifications((prev) => prev.filter((item) => item.id !== q.id))}
                    className="col-span-1 h-8 inline-flex items-center justify-center text-[#76787E] hover:text-[#BE123C]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Previous Hospital Experience History editor */}
          <div className="pt-4 border-t border-[#ECEAE4] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm text-[#111214]">
                Previous Experience &amp; Hospital History
              </h3>
              <button
                type="button"
                onClick={addExperience}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Experience</span>
              </button>
            </div>

            <div className="space-y-3">
              {experienceHistory.map((h, idx) => (
                <div key={h.id} className="bg-[#FAF9F6] border border-[#E4E2DC] rounded-lg p-3 space-y-2">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      placeholder="Role / Title"
                      aria-label={`Experience ${idx + 1} role`}
                      value={h.role}
                      onChange={(e) =>
                        setExperienceHistory((prev) =>
                          prev.map((item) => (item.id === h.id ? { ...item, role: e.target.value } : item)),
                        )
                      }
                      className="col-span-4 h-8 px-2.5 bg-white border border-[#E4E2DC] rounded text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Hospital / Institution"
                      aria-label={`Experience ${idx + 1} institution`}
                      value={h.institution}
                      onChange={(e) =>
                        setExperienceHistory((prev) =>
                          prev.map((item) => (item.id === h.id ? { ...item, institution: e.target.value } : item)),
                        )
                      }
                      className="col-span-4 h-8 px-2.5 bg-white border border-[#E4E2DC] rounded text-xs"
                    />
                    <input
                      type="text"
                      placeholder="City, State"
                      aria-label={`Experience ${idx + 1} location`}
                      value={h.location}
                      onChange={(e) =>
                        setExperienceHistory((prev) =>
                          prev.map((item) => (item.id === h.id ? { ...item, location: e.target.value } : item)),
                        )
                      }
                      className="col-span-3 h-8 px-2.5 bg-white border border-[#E4E2DC] rounded text-xs"
                    />
                    <button
                      type="button"
                      aria-label={`Remove experience ${idx + 1}`}
                      onClick={() => setExperienceHistory((prev) => prev.filter((item) => item.id !== h.id))}
                      className="col-span-1 h-8 inline-flex items-center justify-center text-[#76787E] hover:text-[#BE123C]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="number"
                      placeholder="Start yr"
                      aria-label={`Experience ${idx + 1} start year`}
                      value={h.startYear}
                      onChange={(e) =>
                        setExperienceHistory((prev) =>
                          prev.map((item) => (item.id === h.id ? { ...item, startYear: Number(e.target.value) } : item)),
                        )
                      }
                      className="col-span-2 h-8 px-2 bg-white border border-[#E4E2DC] rounded font-mono text-xs"
                    />
                    <input
                      type="number"
                      placeholder="End (blank=now)"
                      aria-label={`Experience ${idx + 1} end year`}
                      value={h.endYear ?? ''}
                      onChange={(e) =>
                        setExperienceHistory((prev) =>
                          prev.map((item) =>
                            item.id === h.id
                              ? { ...item, endYear: e.target.value === '' ? null : Number(e.target.value) }
                              : item,
                          ),
                        )
                      }
                      className="col-span-2 h-8 px-2 bg-white border border-[#E4E2DC] rounded font-mono text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Summary of clinical & surgical scope"
                      aria-label={`Experience ${idx + 1} summary`}
                      value={h.summary}
                      onChange={(e) =>
                        setExperienceHistory((prev) =>
                          prev.map((item) => (item.id === h.id ? { ...item, summary: e.target.value } : item)),
                        )
                      }
                      className="col-span-8 h-8 px-2.5 bg-white border border-[#E4E2DC] rounded text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#ECEAE4]">
            <div>
              <label htmlFor="doc-certs" className="block text-xs font-semibold text-[#111214] mb-1">
                Board Certifications (one per line)
              </label>
              <textarea id="doc-certs" rows={3} value={certsText} onChange={(e) => setCertsText(e.target.value)} className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-xs" />
            </div>
            <div>
              <label htmlFor="doc-specs" className="block text-xs font-semibold text-[#111214] mb-1">
                Key Specialties &amp; Procedures (one per line)
              </label>
              <textarea id="doc-specs" rows={3} value={specialtiesText} onChange={(e) => setSpecialtiesText(e.target.value)} className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-xs" />
            </div>
          </div>

          {serverError && (
            <p role="alert" className="text-xs font-medium text-[#BE123C] bg-[#FFF1F2] border border-[#FECDD3] rounded-lg px-3 py-2">
              {serverError}
            </p>
          )}

          <div className="pt-4 border-t border-[#E4E2DC] flex justify-end gap-2.5">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-medium text-[#52545A] border border-[#E4E2DC] rounded-lg">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold text-white bg-[#111214] rounded-lg hover:bg-[#27292E] disabled:opacity-60"
            >
              {saving ? 'Saving...' : doctor ? 'Save Physician Profile' : 'Create Physician Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

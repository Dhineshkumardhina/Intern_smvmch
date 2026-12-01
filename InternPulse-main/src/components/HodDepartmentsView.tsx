import React, { useState, useEffect } from 'react';
import {
  Building2,
  Plus,
  Pencil,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Power,
  X,
} from 'lucide-react';
import { AuthUser } from '../core/auth/authUser';
import { DepartmentRecord } from '../data/initialData';
import { internshipRepository } from '../core/repository/internshipRepository';

interface HodDepartmentsViewProps {
  currentUser: AuthUser;
}

export const HodDepartmentsView: React.FC<HodDepartmentsViewProps> = ({ currentUser }) => {
  const [departments, setDepartments] = useState<DepartmentRecord[]>(() =>
    internshipRepository.getAllDepartments(currentUser)
  );
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [hodName, setHodName] = useState(currentUser.name || '');
  const [contactEmail, setContactEmail] = useState('');
  const [maxCapacity, setMaxCapacity] = useState('120');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const sync = () => setDepartments(internshipRepository.getAllDepartments(currentUser));
    sync();
    return internshipRepository.subscribe(sync);
  }, [currentUser]);

  const resetForm = () => {
    setEditingCode(null);
    setCode('');
    setName('');
    setHodName(currentUser.name || '');
    setContactEmail('');
    setMaxCapacity('120');
    setDescription('');
  };

  const handleEdit = (dept: DepartmentRecord) => {
    setEditingCode(dept.code);
    setCode(dept.code);
    setName(dept.name);
    setHodName(dept.hodName || currentUser.name || '');
    setContactEmail(dept.contactEmail || '');
    setMaxCapacity(String(dept.maxStudentCapacity || 120));
    setDescription(dept.description || '');
    setFeedback(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      const saved = await internshipRepository.saveDepartmentAsHod(
        {
          code,
          name,
          hodName,
          contactEmail,
          maxStudentCapacity: Number(maxCapacity) || 120,
          description,
        },
        currentUser
      );
      setFeedback({
        type: 'success',
        text: editingCode
          ? `Department ${saved.code} (${saved.name}) updated.`
          : `Department ${saved.code} (${saved.name}) created and ready for mentor & intern assignment.`,
      });
      resetForm();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to save department.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (dept: DepartmentRecord) => {
    setFeedback(null);
    try {
      const next = dept.status === 'active' ? 'inactive' : 'active';
      await internshipRepository.toggleDepartmentStatusAsHod(dept.code, next, currentUser);
      setFeedback({
        type: 'success',
        text: `Department ${dept.code} marked ${next}.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to update department status.' });
    }
  };

  const handleDelete = async (dept: DepartmentRecord) => {
    setFeedback(null);
    try {
      await internshipRepository.deleteDepartmentAsHod(dept.code, currentUser);
      setFeedback({ type: 'success', text: `Department ${dept.code} removed.` });
      if (editingCode === dept.code) resetForm();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to delete department.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-neutral-200 p-5">
        <h2 className="text-base font-bold text-neutral-900 flex items-center space-x-2">
          <Building2 className="w-4 h-4 text-[#3A4482]" />
          <span>SMVMCH Department Configuration</span>
        </h2>
        <p className="text-xs text-neutral-500 mt-1">
          Create and manage official Sri Manakula Vinayagar Medical College &amp; Hospital clinical/internship departments. Departments configured here appear automatically across Web, Android, and iOS portals.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center space-x-2 ${
            feedback.type === 'success'
              ? 'bg-neutral-50 border-[#3A4482]/30 text-neutral-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#3A4482] shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
          )}
          <span className="font-medium">{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white rounded-xl border border-neutral-200 p-5">
          <div className="flex items-center justify-between border-b border-neutral-100 pb-3 mb-4">
            <h3 className="text-sm font-bold text-neutral-900">
              {editingCode ? `Edit Department (${editingCode})` : 'Add Clinical / Academic Department'}
            </h3>
            {editingCode && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-neutral-500 hover:text-neutral-900 inline-flex items-center space-x-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            )}
          </div>

          <form onSubmit={handleSave} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Department Code <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={code}
                  disabled={Boolean(editingCode)}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="Short code (e.g. MED)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 uppercase focus:outline-none focus:border-[#3A4482] disabled:bg-neutral-100"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Intern Capacity
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={maxCapacity}
                  onChange={(e) => setMaxCapacity(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Department Name <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Official SMVMCH department title"
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Department Head
                </label>
                <input
                  type="text"
                  value={hodName}
                  onChange={(e) => setHodName(e.target.value)}
                  placeholder="Head / Coordinator Name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                />
              </div>
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Department Email
                </label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="dept@smvmch.ac.in"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Description / Posting Notes
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Clinical posting schedule or ward notes"
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 px-4 bg-[#3A4482] hover:bg-[#2D3566] text-white font-semibold rounded-xl flex items-center justify-center space-x-2 disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span>{saving ? 'Saving...' : editingCode ? 'Update Department' : 'Create Department'}</span>
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
            <h3 className="text-sm font-bold text-neutral-900">
              Configured Departments ({departments.length})
            </h3>
          </div>

          {departments.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2 border border-dashed border-neutral-200 rounded-xl bg-neutral-50/50">
              <Building2 className="w-8 h-8 text-neutral-400 mx-auto" />
              <div className="text-sm font-semibold text-neutral-800">No departments configured yet</div>
              <p className="text-xs text-neutral-500 max-w-sm mx-auto">
                Use the form to register SMVMCH clinical departments before adding mentors and student interns.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {departments.map((d) => (
                <div
                  key={d.id}
                  className="p-3.5 rounded-xl border border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-neutral-50/70"
                >
                  <div className="min-w-0">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-neutral-100 text-neutral-900">
                        {d.code}
                      </span>
                      <span className="font-semibold text-xs text-neutral-900 truncate">
                        {d.name}
                      </span>
                      <span
                        className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ${
                          d.status === 'active'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-neutral-100 text-neutral-600 border-neutral-300'
                        }`}
                      >
                        {d.status}
                      </span>
                    </div>
                    {d.hodName && (
                      <p className="text-[11px] text-neutral-500 mt-1">
                        Head: {d.hodName} {d.contactEmail ? `• ${d.contactEmail}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center space-x-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleEdit(d)}
                      title="Edit department"
                      className="p-2 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-neutral-700"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(d)}
                      title={d.status === 'active' ? 'Deactivate' : 'Activate'}
                      className="p-2 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-neutral-700"
                    >
                      <Power className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(d)}
                      title="Delete department"
                      className="p-2 rounded-lg border border-neutral-200 hover:bg-red-50 hover:border-red-200 text-neutral-700 hover:text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

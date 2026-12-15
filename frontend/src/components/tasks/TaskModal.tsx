import { FormEvent, useEffect, useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import Modal from '../ui/Modal';
import { api, getApiError } from '../../api/client';
import { TASK_STATUSES, STATUS_LABEL, PRIORITIES, PRIORITY_LABEL, TaskStatus } from '../../utils/constants';
import { toDateInput } from '../../utils/format';

export interface TaskFormData {
  _id?: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: string;
  labels: string[];
  assignee: string; // user id or ''
  dueDate: string | null;
}

interface Member { _id: string; name: string; role?: string }

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  projectId: string;
  members: Member[];
  task?: TaskFormData | null; // null/undefined = create mode
  canManage: boolean; // manager+ can edit all fields
  currentUserId: string;
  onDelete?: (taskId: string) => void;
}

const empty: TaskFormData = {
  title: '', description: '', status: 'todo', priority: 'medium', labels: [], assignee: '', dueDate: null,
};

export default function TaskModal({ open, onClose, onSaved, projectId, members, task, canManage, currentUserId, onDelete }: Props) {
  const isEdit = !!task?._id;
  const [form, setForm] = useState<TaskFormData>(empty);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (task) {
      setForm({
        _id: task._id,
        title: task.title,
        description: task.description ?? '',
        status: task.status,
        priority: task.priority,
        labels: task.labels ?? [],
        assignee: task.assignee ?? '',
        dueDate: task.dueDate ?? null,
      });
    } else {
      setForm({ ...empty });
    }
  }, [open, task]);

  // Members may only change status, and only on their own tasks. The backend enforces this too.
  const isAssignee = !!task?._id && form.assignee === currentUserId;
  const readOnlyBasics = !canManage;
  const canEditStatus = canManage || (isEdit && isAssignee);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.title.trim().length < 2) return setError('Task title is required (at least 2 characters).');

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        status: form.status,
      };
      if (canManage) {
        payload.title = form.title.trim();
        payload.description = form.description.trim();
        payload.priority = form.priority;
        payload.labels = form.labels;
        payload.assignee = form.assignee || null;
        payload.dueDate = form.dueDate || null;
      }

      if (isEdit) {
        await api.patch(`/tasks/${task!._id}`, payload);
      } else {
        await api.post('/tasks', { ...payload, project: projectId });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!task?._id || !onDelete) return;
    setSaving(true);
    try {
      await api.delete(`/tasks/${task._id}`);
      onDelete(task._id);
      onClose();
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={isEdit ? 'Task details' : 'New task'}
      wide
      footer={
        <>
          {isEdit && canManage && onDelete && (
            confirmDelete ? (
              <button className="btn-danger mr-auto" onClick={() => void handleDelete()} disabled={saving}>
                <Trash2 className="w-4 h-4" /> Tap again to confirm
              </button>
            ) : (
              <button className="btn-ghost mr-auto !text-red-600 hover:!bg-red-50" onClick={() => setConfirmDelete(true)} disabled={saving}>
                <Trash2 className="w-4 h-4" /> Delete
              </button>
            )
          )}
          <button className="btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn-primary" onClick={(e) => void onSubmit(e as unknown as FormEvent)} disabled={saving}>
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create task'}
          </button>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {readOnlyBasics && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            As a member you can only update the status of tasks assigned to you. Managers can edit all fields.
          </div>
        )}

        <div>
          <label className="label" htmlFor="t-title">Title *</label>
          <input id="t-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
            disabled={saving || readOnlyBasics} placeholder="e.g. Build responsive navigation" autoFocus />
        </div>

        <div>
          <label className="label" htmlFor="t-desc">Description</label>
          <textarea id="t-desc" className="input min-h-[70px]" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
            disabled={saving || readOnlyBasics} placeholder="Optional details…" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label" htmlFor="t-status">Status</label>
            <select id="t-status" className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as TaskStatus })}
              disabled={saving || !canEditStatus}>
              {TASK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="t-priority">Priority</label>
            <select id="t-priority" className="input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}
              disabled={saving || readOnlyBasics}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="t-assignee">Assignee</label>
            <select id="t-assignee" className="input" value={form.assignee} onChange={(e) => setForm({ ...form, assignee: e.target.value })}
              disabled={saving || readOnlyBasics}>
              <option value="">Unassigned</option>
              {members.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="t-due">Due date</label>
            <input id="t-due" type="date" className="input" value={toDateInput(form.dueDate)}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value || null })}
              disabled={saving || readOnlyBasics} />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="t-labels">Labels <span className="text-slate-400 font-normal">(comma separated)</span></label>
          <input id="t-labels" className="input" value={form.labels.join(', ')}
            onChange={(e) => setForm({ ...form, labels: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
            disabled={saving || readOnlyBasics} placeholder="bug, frontend" />
        </div>

        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}

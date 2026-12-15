import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search, FolderKanban, CalendarDays, Users as UsersIcon, Loader2, Filter } from 'lucide-react';
import { api, getApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import PageHeader from '../components/ui/PageHeader';
import Modal from '../components/ui/Modal';
import EmptyState from '../components/ui/EmptyState';
import Badge from '../components/ui/Badge';
import Avatar from '../components/ui/Avatar';
import ProgressBar from '../components/ui/ProgressBar';
import { StatSkeletons } from '../components/ui/Skeleton';
import { formatDate } from '../utils/format';
import {
  PROJECT_STATUSES, PROJECT_STATUS_LABEL, PROJECT_STATUS_STYLE, PRIORITIES, PRIORITY_LABEL, PRIORITY_STYLE,
} from '../utils/constants';

interface Project {
  _id: string;
  name: string;
  description: string;
  status: string;
  priority: string;
  startDate: string | null;
  dueDate: string | null;
  tags: string[];
  owner: { _id: string; name: string };
  members: { _id: string; name: string }[];
  stats: { total: number; completed: number; overdue: number; progress: number };
}

const emptyForm = { name: '', description: '', status: 'planning', priority: 'medium', startDate: '', dueDate: '', tags: '' };

export default function Projects() {
  const { canManage } = useAuth();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();

  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [sort, setSort] = useState('newest');

  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (status) qs.set('status', status);
      if (priority) qs.set('priority', priority);
      qs.set('sort', sort);
      const res = await api.get(`/projects?${qs.toString()}`);
      setProjects(res.data.data);
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [search, status, priority, sort]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 250); // debounce search
    return () => window.clearTimeout(t);
  }, [load]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (form.name.trim().length < 2) return setFormError('Project name is required (at least 2 characters).');
    setSaving(true);
    try {
      const res = await api.post('/projects', {
        name: form.name.trim(),
        description: form.description.trim(),
        status: form.status,
        priority: form.priority,
        startDate: form.startDate || null,
        dueDate: form.dueDate || null,
        tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
      });
      success('Project created.');
      setShowCreate(false);
      setForm(emptyForm);
      navigate(`/projects/${res.data.data._id}`);
    } catch (err) {
      setFormError(getApiError(err).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Projects"
        subtitle="All projects you own or belong to."
        actions={
          canManage && (
            <button className="btn-primary" onClick={() => setShowCreate(true)}>
              <Plus className="w-4 h-4" /> New project
            </button>
          )
        }
      />

      {/* Filters */}
      <div className="card p-3 mb-4 flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input className="input !pl-9" placeholder="Search projects by name or tag…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search projects" />
        </div>
        <select className="input sm:w-40" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{PROJECT_STATUS_LABEL[s]}</option>)}
        </select>
        <select className="input sm:w-36" value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Filter by priority">
          <option value="">All priorities</option>
          {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
        </select>
        <select className="input sm:w-44" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort projects">
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="deadline">Deadline soonest</option>
          <option value="name">Name A–Z</option>
          <option value="priority">Priority</option>
        </select>
      </div>

      {loading ? (
        <StatSkeletons n={6} />
      ) : error ? (
        <div className="card card-pad text-center py-10">
          <p className="text-sm text-red-600 mb-3">{error}</p>
          <button className="btn-primary" onClick={() => void load()}>Try again</button>
        </div>
      ) : projects.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<FolderKanban className="w-6 h-6" />}
            title={search || status || priority ? 'No projects match your filters' : 'No projects yet'}
            description={
              search || status || priority
                ? 'Try clearing the search or filters.'
                : canManage
                  ? 'Create your first project and start adding tasks and team members.'
                  : 'You are not a member of any project yet. Ask a manager to add you.'
            }
            action={
              canManage && !search && !status && !priority ? (
                <button className="btn-primary" onClick={() => setShowCreate(true)}><Plus className="w-4 h-4" /> New project</button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {projects.map((p) => (
            <Link key={p._id} to={`/projects/${p._id}`} className="card card-pad hover:shadow-md hover:border-brand-200 transition-all group block">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold text-slate-900 group-hover:text-brand-700 line-clamp-1">{p.name}</h3>
                <Badge className={PROJECT_STATUS_STYLE[p.status as keyof typeof PROJECT_STATUS_STYLE]}>{PROJECT_STATUS_LABEL[p.status as keyof typeof PROJECT_STATUS_LABEL]}</Badge>
              </div>
              <p className="text-xs text-slate-500 mt-1 line-clamp-2 min-h-[2rem]">{p.description || 'No description.'}</p>

              {p.tags.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-2">
                  {p.tags.slice(0, 3).map((t) => <span key={t} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">#{t}</span>)}
                </div>
              )}

              <div className="mt-3">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span>{p.stats.completed}/{p.stats.total} tasks</span>
                  <span className="font-semibold text-slate-700">{p.stats.progress}%</span>
                </div>
                <ProgressBar value={p.stats.progress} />
              </div>

              <div className="mt-3 flex items-center justify-between">
                <div className="flex -space-x-1.5">
                  {p.members.slice(0, 4).map((m) => <Avatar key={m._id} name={m.name} size="xs" />)}
                  {p.members.length > 4 && <span className="w-6 h-6 rounded-full bg-slate-200 text-slate-600 text-[10px] font-semibold flex items-center justify-center">+{p.members.length - 4}</span>}
                </div>
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <Badge className={PRIORITY_STYLE[p.priority as keyof typeof PRIORITY_STYLE]}>{PRIORITY_LABEL[p.priority as keyof typeof PRIORITY_LABEL]}</Badge>
                  {p.dueDate && (
                    <span className={`inline-flex items-center gap-1 ${p.stats.overdue > 0 ? 'text-red-600 font-medium' : ''}`}>
                      <CalendarDays className="w-3 h-3" /> {formatDate(p.dueDate)}
                    </span>
                  )}
                </div>
              </div>

              {p.stats.overdue > 0 && (
                <p className="mt-2 text-[11px] text-red-600 font-medium">{p.stats.overdue} overdue task{p.stats.overdue === 1 ? '' : 's'}</p>
              )}
            </Link>
          ))}
        </div>
      )}

      {/* Create modal */}
      <Modal
        open={showCreate}
        onClose={() => !saving && setShowCreate(false)}
        title="Create project"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setShowCreate(false)} disabled={saving}>Cancel</button>
            <button className="btn-primary" onClick={(e) => void onCreate(e as unknown as FormEvent)} disabled={saving}>
              {saving && <Loader2 className="w-4 h-4 animate-spin" />} {saving ? 'Creating…' : 'Create project'}
            </button>
          </>
        }
      >
        <form onSubmit={onCreate} className="space-y-4" noValidate>
          <div>
            <label className="label" htmlFor="pname">Project name *</label>
            <input id="pname" className="input" placeholder="Website Redesign" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} disabled={saving} autoFocus />
          </div>
          <div>
            <label className="label" htmlFor="pdesc">Description</label>
            <textarea id="pdesc" className="input min-h-[80px]" placeholder="What is this project about?" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} disabled={saving} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="pstatus">Status</label>
              <select id="pstatus" className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} disabled={saving}>
                {PROJECT_STATUSES.filter((s) => s !== 'archived').map((s) => <option key={s} value={s}>{PROJECT_STATUS_LABEL[s]}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="ppriority">Priority</label>
              <select id="ppriority" className="input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} disabled={saving}>
                {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="pstart">Start date</label>
              <input id="pstart" type="date" className="input" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} disabled={saving} />
            </div>
            <div>
              <label className="label" htmlFor="pdue">Due date</label>
              <input id="pdue" type="date" className="input" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} disabled={saving} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="ptags">Tags <span className="text-slate-400 font-normal">(comma separated)</span></label>
            <input id="ptags" className="input" placeholder="design, frontend" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} disabled={saving} />
          </div>
          {formError && <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700" role="alert">{formError}</div>}
        </form>
      </Modal>
    </div>
  );
}

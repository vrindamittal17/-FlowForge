import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, ListChecks, AlertTriangle, CalendarDays } from 'lucide-react';
import { api, getApiError } from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Badge from '../components/ui/Badge';
import Avatar from '../components/ui/Avatar';
import { SkeletonRow } from '../components/ui/Skeleton';
import { formatDate, isOverdue } from '../utils/format';
import {
  TASK_STATUSES, STATUS_LABEL, STATUS_STYLE, STATUS_DOT, PRIORITIES, PRIORITY_LABEL, PRIORITY_STYLE,
} from '../utils/constants';

interface TaskRow {
  _id: string;
  title: string;
  status: keyof typeof STATUS_LABEL;
  priority: keyof typeof PRIORITY_LABEL;
  dueDate: string | null;
  labels: string[];
  assignee: { _id: string; name: string } | null;
  project: { _id: string; name: string } | null;
}

export default function Tasks() {
  const [params, setParams] = useSearchParams();

  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [projects, setProjects] = useState<{ _id: string; name: string }[]>([]);
  const [users, setUsers] = useState<{ _id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters synced with URL query params (shareable links, back/forward works)
  const search = params.get('search') ?? '';
  const status = params.get('status') ?? '';
  const priority = params.get('priority') ?? '';
  const assignee = params.get('assignee') ?? '';
  const project = params.get('project') ?? '';
  const overdue = params.get('overdue') === 'true';
  const sort = params.get('sort') ?? 'created';

  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  }

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (status) qs.set('status', status);
      if (priority) qs.set('priority', priority);
      if (assignee) qs.set('assignee', assignee);
      if (project) qs.set('project', project);
      if (overdue) qs.set('overdue', 'true');
      qs.set('sort', sort);
      const res = await api.get(`/tasks?${qs.toString()}`);
      setTasks(res.data.data);
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [search, status, priority, assignee, project, overdue, sort]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(t);
  }, [load]);

  useEffect(() => {
    // Load filter options once
    void (async () => {
      try {
        const [p, u] = await Promise.all([api.get('/projects?sort=name'), api.get('/users')]);
        setProjects(p.data.data.map((x: any) => ({ _id: x._id, name: x.name })));
        setUsers(u.data.data.map((x: any) => ({ _id: x._id, name: x.name })));
      } catch { /* filters still work without options */ }
    })();
  }, []);

  const hasFilters = !!(search || status || priority || assignee || project || overdue);

  return (
    <div>
      <PageHeader title="Tasks" subtitle="Every task across the projects you have access to. Click a task to open its project board." />

      <div className="card p-3 mb-4 space-y-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input className="input !pl-9" placeholder="Search tasks by title…" value={search}
              onChange={(e) => setFilter('search', e.target.value)} aria-label="Search tasks" />
          </div>
          <select className="input sm:w-40" value={status} onChange={(e) => setFilter('status', e.target.value)} aria-label="Filter by status">
            <option value="">All statuses</option>
            {TASK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
          <select className="input sm:w-36" value={priority} onChange={(e) => setFilter('priority', e.target.value)} aria-label="Filter by priority">
            <option value="">All priorities</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
          </select>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <select className="input sm:w-44" value={assignee} onChange={(e) => setFilter('assignee', e.target.value)} aria-label="Filter by assignee">
            <option value="">Any assignee</option>
            <option value="me">Assigned to me</option>
            <option value="unassigned">Unassigned</option>
            {users.map((u) => <option key={u._id} value={u._id}>{u.name}</option>)}
          </select>
          <select className="input sm:w-52" value={project} onChange={(e) => setFilter('project', e.target.value)} aria-label="Filter by project">
            <option value="">All projects</option>
            {projects.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
          </select>
          <select className="input sm:w-44" value={sort} onChange={(e) => setFilter('sort', e.target.value === 'created' ? '' : e.target.value)} aria-label="Sort tasks">
            <option value="created">Newest first</option>
            <option value="due">Deadline soonest</option>
            <option value="priority">Priority</option>
            <option value="title">Title A–Z</option>
          </select>
          <label className="inline-flex items-center gap-2 text-sm text-slate-600 px-2 whitespace-nowrap cursor-pointer">
            <input type="checkbox" className="rounded border-slate-300 text-brand-600 focus:ring-brand-500" checked={overdue}
              onChange={(e) => setFilter('overdue', e.target.checked ? 'true' : '')} />
            <AlertTriangle className="w-3.5 h-3.5 text-red-500" /> Overdue only
          </label>
          {hasFilters && (
            <button className="btn-ghost !text-slate-500" onClick={() => setParams({}, { replace: true })}>Clear filters</button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="card card-pad"><SkeletonRow /><SkeletonRow /><SkeletonRow /><SkeletonRow /></div>
      ) : error ? (
        <div className="card card-pad text-center py-10">
          <p className="text-sm text-red-600 mb-3">{error}</p>
          <button className="btn-primary" onClick={() => void load()}>Try again</button>
        </div>
      ) : tasks.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<ListChecks className="w-6 h-6" />}
            title={hasFilters ? 'No tasks match your filters' : 'No tasks yet'}
            description={hasFilters ? 'Try clearing some filters.' : 'Tasks created inside projects will appear here.'}
            action={hasFilters ? <button className="btn-secondary" onClick={() => setParams({}, { replace: true })}>Clear filters</button> : undefined}
          />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Task</th>
                  <th className="px-4 py-2.5 font-medium hidden md:table-cell">Project</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium hidden sm:table-cell">Priority</th>
                  <th className="px-4 py-2.5 font-medium hidden lg:table-cell">Assignee</th>
                  <th className="px-4 py-2.5 font-medium">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tasks.map((t) => (
                  <tr key={t._id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <Link to={`/projects/${t.project?._id}`} className="font-medium text-slate-800 hover:text-brand-700">{t.title}</Link>
                      {t.labels?.length > 0 && (
                        <div className="flex gap-1 mt-1">{t.labels.slice(0, 3).map((l) => <span key={l} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">#{l}</span>)}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      {t.project ? <Link to={`/projects/${t.project._id}`} className="text-slate-600 hover:text-brand-700">{t.project.name}</Link> : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_STYLE[t.status]}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT[t.status]}`} />{STATUS_LABEL[t.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell"><Badge className={PRIORITY_STYLE[t.priority]}>{PRIORITY_LABEL[t.priority]}</Badge></td>
                    <td className="px-4 py-3 hidden lg:table-cell">
                      {t.assignee ? (
                        <span className="inline-flex items-center gap-1.5"><Avatar name={t.assignee.name} size="xs" /><span className="text-slate-700">{t.assignee.name}</span></span>
                      ) : <span className="text-slate-400">Unassigned</span>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {t.dueDate ? (
                        <span className={`inline-flex items-center gap-1 ${isOverdue(t) ? 'text-red-600 font-medium' : 'text-slate-500'}`}>
                          <CalendarDays className="w-3 h-3" /> {formatDate(t.dueDate)}
                        </span>
                      ) : <span className="text-slate-400">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 border-t border-slate-100 text-xs text-slate-400">{tasks.length} task{tasks.length === 1 ? '' : 's'}</div>
        </div>
      )}
      <p className="text-xs text-slate-400 mt-3">
        Tip: open a project to change a task's status from its Kanban board. As a member you can move tasks assigned to you.
      </p>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, CalendarDays, Plus, Users as UsersIcon, Settings, ListChecks, KanbanSquare, Clock3,
  Activity as ActivityIcon, Trash2, UserPlus, X, Loader2, AlertTriangle, Pencil,
} from 'lucide-react';
import { api, getApiError } from '../api/client';
import { useAuth, userId as getUserId } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useSocket, useProjectRoom } from '../context/SocketContext';
import Badge from '../components/ui/Badge';
import Avatar from '../components/ui/Avatar';
import ProgressBar from '../components/ui/ProgressBar';
import EmptyState from '../components/ui/EmptyState';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Modal from '../components/ui/Modal';
import KanbanBoard, { KanbanTask } from '../components/tasks/KanbanBoard';
import TaskModal, { TaskFormData } from '../components/tasks/TaskModal';
import { formatDate, timeAgo, isOverdue } from '../utils/format';
import {
  PROJECT_STATUSES, PROJECT_STATUS_LABEL, PROJECT_STATUS_STYLE, PRIORITIES, PRIORITY_LABEL, PRIORITY_STYLE,
  STATUS_LABEL, STATUS_STYLE, ACTIVITY_TEXT, TaskStatus,
} from '../utils/constants';

interface Member { _id: string; name: string; email: string; role: string }
interface Project {
  _id: string; name: string; description: string; status: string; priority: string;
  startDate: string | null; dueDate: string | null; tags: string[];
  owner: Member; members: Member[];
}
interface Stats {
  total: number; completed: number; overdue: number; pending: number; progress: number;
  byStatus: Record<string, number>;
}

type Tab = 'overview' | 'board' | 'list' | 'members' | 'activity';

export default function ProjectDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, isAdmin, canManage } = useAuth();
  const { success, error: toastError } = useToast();
  const socket = useSocket();
  useProjectRoom(id);

  const [project, setProject] = useState<Project | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [tasks, setTasks] = useState<KanbanTask[]>([]);
  const [activity, setActivity] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('overview');

  const [taskModal, setTaskModal] = useState<{ open: boolean; task: TaskFormData | null }>({ open: false, task: null });
  const [showAddMember, setShowAddMember] = useState(false);
  const [allUsers, setAllUsers] = useState<Member[]>([]);
  const [addingMember, setAddingMember] = useState<string | null>(null);
  const [confirmDeleteProject, setConfirmDeleteProject] = useState(false);
  const [deletingProject, setDeletingProject] = useState(false);
  const [removingMember, setRemovingMember] = useState<string | null>(null);

  // Edit project modal
  const [showEdit, setShowEdit] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', description: '', status: 'planning', priority: 'medium', startDate: '', dueDate: '', tags: '' });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const res = await api.get(`/projects/${id}`);
      const { project: p, stats: s, tasks: t, activity: a } = res.data.data;
      setProject(p);
      setStats(s);
      setTasks(t);
      setActivity(a);
      setError(null);
    } catch (err) {
      const e = getApiError(err);
      setError(e.status === 403 ? 'You do not have access to this project.' : e.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  // ---------- Real-time sync via Socket.IO (room: project:<id>) ----------
  useEffect(() => {
    if (!socket) return;
    const onTaskUpsert = (task: KanbanTask) => {
      setTasks((prev) => {
        const exists = prev.some((t) => t._id === task._id);
        return exists ? prev.map((t) => (t._id === task._id ? task : t)) : [...prev, task];
      });
      void refreshStats();
    };
    const onTaskDelete = (payload: { _id: string }) => {
      setTasks((prev) => prev.filter((t) => t._id !== payload._id));
      void refreshStats();
    };
    const onActivity = (a: any) => setActivity((prev) => [a, ...prev].slice(0, 50));
    const onProjectUpdated = () => void load();

    socket.on('task:created', onTaskUpsert);
    socket.on('task:updated', onTaskUpsert);
    socket.on('task:deleted', onTaskDelete);
    socket.on('activity:new', onActivity);
    socket.on('project:updated', onProjectUpdated);
    return () => {
      socket.off('task:created', onTaskUpsert);
      socket.off('task:updated', onTaskUpsert);
      socket.off('task:deleted', onTaskDelete);
      socket.off('activity:new', onActivity);
      socket.off('project:updated', onProjectUpdated);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, id]);

  // Recompute local stats from tasks after realtime updates (server is still the source of truth on reload)
  const refreshStats = useCallback(async () => {
    if (!id) return;
    try {
      const res = await api.get(`/projects/${id}`);
      setStats(res.data.data.stats);
      setProject(res.data.data.project);
    } catch { /* ignore */ }
  }, [id]);

  const localStats = useMemo(() => {
    // Use server stats; fall back to local computation while realtime events stream in
    if (stats) return stats;
    const byStatus: Record<string, number> = { todo: 0, in_progress: 0, in_review: 0, completed: 0 };
    for (const t of tasks) byStatus[t.status] = (byStatus[t.status] ?? 0) + 1;
    const total = tasks.length;
    const completed = byStatus.completed;
    return { total, completed, overdue: 0, pending: total - completed, progress: total ? Math.round((completed / total) * 100) : 0, byStatus };
  }, [stats, tasks]);

  // ---------- Kanban move: optimistic UI + PATCH persist + realtime broadcast ----------
  async function moveTask(taskId: string, newStatus: TaskStatus) {
    const prev = tasks;
    setTasks((ts) => ts.map((t) => (t._id === taskId ? { ...t, status: newStatus } : t)));
    try {
      await api.patch(`/tasks/${taskId}`, { status: newStatus });
      void refreshStats();
    } catch (err) {
      setTasks(prev); // rollback
      toastError(getApiError(err).message);
    }
  }

  async function openAddMember() {
    setShowAddMember(true);
    try {
      const res = await api.get('/users');
      setAllUsers(res.data.data);
    } catch (err) {
      toastError(getApiError(err).message);
    }
  }

  async function addMember(userId: string) {
    setAddingMember(userId);
    try {
      const res = await api.post(`/projects/${id}/members`, { userId });
      success('Member added.');
      setProject((p) => (p ? { ...p, members: res.data.data } : p));
    } catch (err) {
      toastError(getApiError(err).message);
    } finally {
      setAddingMember(null);
    }
  }

  async function removeMember(userId: string) {
    setRemovingMember(userId);
    try {
      const res = await api.delete(`/projects/${id}/members/${userId}`);
      success('Member removed.');
      setProject((p) => (p ? { ...p, members: res.data.data } : p));
    } catch (err) {
      toastError(getApiError(err).message);
    } finally {
      setRemovingMember(null);
    }
  }

  function openEdit() {
    if (!project) return;
    setEditForm({
      name: project.name,
      description: project.description ?? '',
      status: project.status,
      priority: project.priority,
      startDate: project.startDate ? project.startDate.slice(0, 10) : '',
      dueDate: project.dueDate ? project.dueDate.slice(0, 10) : '',
      tags: (project.tags ?? []).join(', '),
    });
    setEditError(null);
    setShowEdit(true);
  }

  async function saveEdit() {
    setEditError(null);
    if (editForm.name.trim().length < 2) return setEditError('Project name must be at least 2 characters.');
    setSavingEdit(true);
    try {
      await api.patch(`/projects/${id}`, {
        name: editForm.name.trim(),
        description: editForm.description.trim(),
        status: editForm.status,
        priority: editForm.priority,
        startDate: editForm.startDate || null,
        dueDate: editForm.dueDate || null,
        tags: editForm.tags.split(',').map((t) => t.trim()).filter(Boolean),
      });
      success('Project updated.');
      setShowEdit(false);
      void load();
    } catch (err) {
      setEditError(getApiError(err).message);
    } finally {
      setSavingEdit(false);
    }
  }

  async function deleteProject() {
    setDeletingProject(true);
    try {
      await api.delete(`/projects/${id}`);
      success('Project deleted.');
      navigate('/projects');
    } catch (err) {
      toastError(getApiError(err).message);
      setDeletingProject(false);
      setConfirmDeleteProject(false);
    }
  }

  function openNewTask() {
    setTaskModal({
      open: true,
      task: null,
    });
  }

  function openTask(t: KanbanTask) {
    setTaskModal({
      open: true,
      task: {
        _id: t._id, title: t.title, description: t.description ?? '', status: t.status,
        priority: t.priority, labels: t.labels ?? [], assignee: t.assignee?._id ?? '',
        dueDate: t.dueDate ?? null,
      },
    });
  }

  const isOwnerOrAdmin = isAdmin || (project && getUserId(project.owner as any) === getUserId(user));
  const projectOwnerId = project ? (project.owner as any)._id ?? (project.owner as any).id : '';
  const amProjectMember = project ? project.members?.some((m) => m._id === getUserId(user)) || projectOwnerId === getUserId(user) : false;
  const canManageThis = canManage || isAdmin; // manage within project is checked server-side; UI mirrors it for convenience
  void amProjectMember;

  // ---------- render ----------
  if (loading) {
    return (
      <div>
        <div className="animate-pulse space-y-3">
          <div className="h-5 w-40 bg-slate-200 rounded" />
          <div className="h-32 bg-slate-200 rounded-xl" />
          <div className="grid grid-cols-4 gap-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-20 bg-slate-200 rounded-xl" />)}</div>
        </div>
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="card card-pad text-center py-14">
        <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto mb-3" />
        <p className="text-sm text-slate-700 font-medium">{error ?? 'Project not found.'}</p>
        <Link to="/projects" className="btn-secondary mt-4 inline-flex"><ArrowLeft className="w-4 h-4" /> Back to projects</Link>
      </div>
    );
  }

  const upcoming = tasks
    .filter((t) => t.status !== 'completed' && t.dueDate)
    .sort((a, b) => new Date(a.dueDate!).getTime() - new Date(b.dueDate!).getTime())
    .slice(0, 5);

  const tabs: { key: Tab; label: string; icon: any }[] = [
    { key: 'overview', label: 'Overview', icon: ListChecks },
    { key: 'board', label: 'Board', icon: KanbanSquare },
    { key: 'list', label: 'Tasks', icon: ListChecks },
    { key: 'members', label: 'Members', icon: UsersIcon },
    { key: 'activity', label: 'Activity', icon: ActivityIcon },
  ];

  return (
    <div>
      {/* Header */}
      <div className="mb-4">
        <Link to="/projects" className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-700 mb-3">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to projects
        </Link>
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl font-semibold text-slate-900">{project.name}</h1>
              <Badge className={PROJECT_STATUS_STYLE[project.status as keyof typeof PROJECT_STATUS_STYLE]}>{PROJECT_STATUS_LABEL[project.status as keyof typeof PROJECT_STATUS_LABEL]}</Badge>
              <Badge className={PRIORITY_STYLE[project.priority as keyof typeof PRIORITY_STYLE]}>{PRIORITY_LABEL[project.priority as keyof typeof PRIORITY_LABEL]} priority</Badge>
            </div>
            {project.description && <p className="text-sm text-slate-500 mt-1.5 max-w-3xl">{project.description}</p>}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2.5 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5" /> {formatDate(project.startDate)} → {formatDate(project.dueDate)}</span>
              <span className="inline-flex items-center gap-1"><UsersIcon className="w-3.5 h-3.5" /> {project.members?.length ?? 0} members</span>
              {project.tags?.map((t) => <span key={t} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">#{t}</span>)}
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {canManage && (
              <button className="btn-secondary" onClick={openEdit}><Settings className="w-4 h-4" /> Edit</button>
            )}
            {isOwnerOrAdmin && (
              <button className="btn-secondary !text-red-600 hover:!bg-red-50 !border-red-200" onClick={() => setConfirmDeleteProject(true)}>
                <Trash2 className="w-4 h-4" /> Delete
              </button>
            )}
            {canManage && (
              <button className="btn-primary" onClick={openNewTask}><Plus className="w-4 h-4" /> New task</button>
            )}
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-4">
        {[
          { label: 'Total tasks', value: localStats.total },
          { label: 'Completed', value: localStats.completed },
          { label: 'In progress', value: localStats.byStatus.in_progress ?? 0 },
          { label: 'Overdue', value: localStats.overdue, tone: localStats.overdue > 0 ? 'text-red-600' : '' },
          { label: 'Progress', value: `${localStats.progress}%` },
        ].map((c) => (
          <div key={c.label} className="card card-pad !py-3.5">
            <p className="text-xs font-medium text-slate-500">{c.label}</p>
            <p className={`text-xl font-semibold mt-0.5 ${c.tone ?? 'text-slate-900'}`}>{c.value}</p>
          </div>
        ))}
      </div>
      <div className="card p-4 mb-5">
        <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
          <span>Overall progress</span><span className="font-semibold text-slate-700">{localStats.progress}%</span>
        </div>
        <ProgressBar value={localStats.progress} />
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-slate-200 mb-4 overflow-x-auto">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors ${
              tab === t.key ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}>
            <t.icon className="w-4 h-4" /> {t.label}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="grid lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            <div className="card card-pad">
              <h2 className="text-sm font-semibold text-slate-800 mb-3">Task breakdown</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(['todo', 'in_progress', 'in_review', 'completed'] as const).map((s) => (
                  <div key={s} className="rounded-lg border border-slate-200 p-3 text-center">
                    <p className="text-2xl font-semibold text-slate-800">{localStats.byStatus[s] ?? 0}</p>
                    <p className="text-xs text-slate-500">{STATUS_LABEL[s]}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="card">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-800">Upcoming deadlines</h2>
                <button className="text-xs font-medium text-brand-600 hover:text-brand-700" onClick={() => setTab('list')}>View all tasks</button>
              </div>
              {upcoming.length === 0 ? (
                <EmptyState icon={<Clock3 className="w-6 h-6" />} title="No upcoming deadlines" description="Tasks with due dates will appear here." />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {upcoming.map((t) => (
                    <li key={t._id} className="flex items-center gap-3 px-5 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-800 truncate">{t.title}</p>
                        <p className="text-xs text-slate-500">{t.assignee?.name ?? 'Unassigned'}</p>
                      </div>
                      <Badge className={STATUS_STYLE[t.status]}>{STATUS_LABEL[t.status]}</Badge>
                      <span className={`text-xs whitespace-nowrap ${isOverdue(t) ? 'text-red-600 font-medium' : 'text-slate-500'}`}>{formatDate(t.dueDate)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="card card-pad">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-slate-800">Recent activity</h2>
                <button className="text-xs font-medium text-brand-600 hover:text-brand-700" onClick={() => setTab('activity')}>View timeline</button>
              </div>
              {activity.length === 0 ? (
                <p className="text-sm text-slate-500 py-4 text-center">No activity recorded yet.</p>
              ) : (
                <ul className="space-y-3">
                  {activity.slice(0, 5).map((a) => {
                    const text = ACTIVITY_TEXT[a.action]?.(a.actor?.name ?? 'Someone', a.entityName, a.meta) ?? `${a.action} ${a.entityName}`;
                    return (
                      <li key={a._id} className="flex items-start gap-2.5">
                        <Avatar name={a.actor?.name} size="xs" />
                        <p className="text-[13px] text-slate-700">
                          <span className="font-medium">{a.actor?.name ?? 'Someone'}</span> {text}
                          <span className="text-slate-400"> · {timeAgo(a.createdAt)}</span>
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div className="card card-pad">
              <h2 className="text-sm font-semibold text-slate-800 mb-3">Team</h2>
              <ul className="space-y-3">
                {project.members?.map((m) => (
                  <li key={m._id} className="flex items-center gap-2.5">
                    <Avatar name={m.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-800 truncate">{m.name}</p>
                      <p className="text-xs text-slate-500 truncate">{m.role}{projectOwnerId === m._id ? ' · owner' : ''}</p>
                    </div>
                  </li>
                ))}
              </ul>
              {canManage && (
                <button className="btn-secondary w-full mt-4" onClick={() => void openAddMember()}>
                  <UserPlus className="w-4 h-4" /> Manage members
                </button>
              )}
            </div>
            <div className="card card-pad">
              <h2 className="text-sm font-semibold text-slate-800 mb-2">Project settings</h2>
              <dl className="text-sm space-y-2">
                <div className="flex justify-between"><dt className="text-slate-500">Status</dt><dd className="font-medium">{PROJECT_STATUS_LABEL[project.status as keyof typeof PROJECT_STATUS_LABEL]}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Priority</dt><dd className="font-medium">{PRIORITY_LABEL[project.priority as keyof typeof PRIORITY_LABEL]}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Start date</dt><dd className="font-medium">{formatDate(project.startDate)}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Due date</dt><dd className="font-medium">{formatDate(project.dueDate)}</dd></div>
              </dl>
              {canManage && (
                <button className="btn-secondary w-full mt-4" onClick={openEdit}><Pencil className="w-4 h-4" /> Edit project</button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* BOARD */}
      {tab === 'board' && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs text-slate-500">
              Drag cards between columns to change status. {canManage ? 'You can move any task.' : 'You can move tasks assigned to you.'}
            </p>
            {canManage && <button className="btn-primary !py-1.5" onClick={openNewTask}><Plus className="w-4 h-4" /> New task</button>}
          </div>
          <KanbanBoard
            tasks={tasks}
            canManage={canManage}
            currentUserId={getUserId(user)}
            onMove={(taskId, newStatus) => void moveTask(taskId, newStatus)}
            onSelect={openTask}
          />
        </div>
      )}

      {/* LIST */}
      {tab === 'list' && (
        <div className="card overflow-hidden">
          {tasks.length === 0 ? (
            <EmptyState icon={<ListChecks className="w-6 h-6" />} title="No tasks yet"
              description={canManage ? 'Create the first task for this project.' : 'A manager will add tasks soon.'}
              action={canManage ? <button className="btn-primary" onClick={openNewTask}><Plus className="w-4 h-4" /> New task</button> : undefined} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Task</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">Priority</th>
                    <th className="px-4 py-2.5 font-medium">Assignee</th>
                    <th className="px-4 py-2.5 font-medium">Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tasks.map((t) => (
                    <tr key={t._id} className="hover:bg-slate-50 cursor-pointer" onClick={() => openTask(t)}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{t.title}</p>
                        {t.labels && t.labels.length > 0 && (
                          <div className="flex gap-1 mt-1">{t.labels.slice(0, 3).map((l) => <span key={l} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">#{l}</span>)}</div>
                        )}
                      </td>
                      <td className="px-4 py-3"><Badge className={STATUS_STYLE[t.status]}>{STATUS_LABEL[t.status]}</Badge></td>
                      <td className="px-4 py-3"><Badge className={PRIORITY_STYLE[t.priority as keyof typeof PRIORITY_STYLE]}>{PRIORITY_LABEL[t.priority as keyof typeof PRIORITY_LABEL]}</Badge></td>
                      <td className="px-4 py-3">
                        {t.assignee ? (
                          <span className="inline-flex items-center gap-1.5"><Avatar name={t.assignee.name} size="xs" /><span className="text-slate-700">{t.assignee.name}</span></span>
                        ) : <span className="text-slate-400">Unassigned</span>}
                      </td>
                      <td className={`px-4 py-3 whitespace-nowrap ${isOverdue(t) ? 'text-red-600 font-medium' : 'text-slate-500'}`}>{formatDate(t.dueDate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MEMBERS */}
      {tab === 'members' && (
        <div className="card">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-800">Project members</h2>
            {canManage && <button className="btn-primary !py-1.5" onClick={() => void openAddMember()}><UserPlus className="w-4 h-4" /> Add member</button>}
          </div>
          <ul className="divide-y divide-slate-100">
            {project.members?.map((m) => (
              <li key={m._id} className="flex items-center gap-3 px-5 py-3.5">
                <Avatar name={m.name} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-800">{m.name} {projectOwnerId === m._id && <span className="text-xs text-brand-600 font-normal">(owner)</span>}</p>
                  <p className="text-xs text-slate-500">{m.email}</p>
                </div>
                <Badge className="bg-slate-100 text-slate-600 capitalize">{m.role}</Badge>
                {canManage && projectOwnerId !== m._id && (
                  <button className="btn-ghost !text-red-600 hover:!bg-red-50" onClick={() => void removeMember(m._id)}
                    disabled={removingMember === m._id} aria-label={`Remove ${m.name}`}>
                    {removingMember === m._id ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ACTIVITY */}
      {tab === 'activity' && (
        <div className="card card-pad">
          {activity.length === 0 ? (
            <EmptyState icon={<ActivityIcon className="w-6 h-6" />} title="No activity yet" />
          ) : (
            <ol className="relative border-l border-slate-200 ml-2 space-y-4">
              {activity.map((a) => {
                const text = ACTIVITY_TEXT[a.action]?.(a.actor?.name ?? 'Someone', a.entityName, a.meta) ?? `${a.action} ${a.entityName}`;
                return (
                  <li key={a._id} className="ml-4">
                    <span className="absolute -left-[5px] mt-1.5 w-2.5 h-2.5 rounded-full bg-brand-500 border-2 border-white" />
                    <p className="text-sm text-slate-700">
                      <span className="font-medium">{a.actor?.name ?? 'Someone'}</span> {text}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">{timeAgo(a.createdAt)}</p>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}

      {/* Task modal (create/edit) */}
      <TaskModal
        open={taskModal.open}
        onClose={() => setTaskModal({ open: false, task: null })}
        onSaved={() => void load()}
        projectId={id!}
        members={project.members ?? []}
        task={taskModal.task}
        canManage={canManage}
        currentUserId={getUserId(user)}
        onDelete={(taskId) => setTasks((prev) => prev.filter((t) => t._id !== taskId))}
      />

      {/* Add member modal */}
      <Modal open={showAddMember} onClose={() => setShowAddMember(false)} title="Add team member">
        {allUsers.filter((u) => !project.members?.some((m) => m._id === u._id)).length === 0 ? (
          <p className="text-sm text-slate-500 py-4 text-center">All workspace users are already members of this project.</p>
        ) : (
          <ul className="divide-y divide-slate-100 -mx-1">
            {allUsers.filter((u) => !project.members?.some((m) => m._id === u._id)).map((u) => (
              <li key={u._id} className="flex items-center gap-3 px-1 py-2.5">
                <Avatar name={u.name} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-800 truncate">{u.name}</p>
                  <p className="text-xs text-slate-500 truncate">{u.email} · {u.role}</p>
                </div>
                <button className="btn-secondary !py-1.5" onClick={() => void addMember(u._id)} disabled={addingMember === u._id}>
                  {addingMember === u._id ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />} Add
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {/* Edit project modal */}
      <Modal
        open={showEdit}
        onClose={() => !savingEdit && setShowEdit(false)}
        title="Edit project"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setShowEdit(false)} disabled={savingEdit}>Cancel</button>
            <button className="btn-primary" onClick={() => void saveEdit()} disabled={savingEdit}>
              {savingEdit && <Loader2 className="w-4 h-4 animate-spin" />} {savingEdit ? 'Saving…' : 'Save changes'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="e-name">Project name *</label>
            <input id="e-name" className="input" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} disabled={savingEdit} />
          </div>
          <div>
            <label className="label" htmlFor="e-desc">Description</label>
            <textarea id="e-desc" className="input min-h-[70px]" value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} disabled={savingEdit} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="e-status">Status</label>
              <select id="e-status" className="input" value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })} disabled={savingEdit}>
                {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{PROJECT_STATUS_LABEL[s]}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="e-priority">Priority</label>
              <select id="e-priority" className="input" value={editForm.priority} onChange={(e) => setEditForm({ ...editForm, priority: e.target.value })} disabled={savingEdit}>
                {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="e-start">Start date</label>
              <input id="e-start" type="date" className="input" value={editForm.startDate} onChange={(e) => setEditForm({ ...editForm, startDate: e.target.value })} disabled={savingEdit} />
            </div>
            <div>
              <label className="label" htmlFor="e-due">Due date</label>
              <input id="e-due" type="date" className="input" value={editForm.dueDate} onChange={(e) => setEditForm({ ...editForm, dueDate: e.target.value })} disabled={savingEdit} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="e-tags">Tags</label>
            <input id="e-tags" className="input" value={editForm.tags} onChange={(e) => setEditForm({ ...editForm, tags: e.target.value })} disabled={savingEdit} placeholder="design, frontend" />
          </div>
          {editError && <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700" role="alert">{editError}</div>}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDeleteProject}
        title="Delete project?"
        message={`This will permanently delete "${project.name}" and all of its tasks. This cannot be undone.`}
        confirmLabel={deletingProject ? 'Deleting…' : 'Delete project'}
        loading={deletingProject}
        onConfirm={() => void deleteProject()}
        onClose={() => setConfirmDeleteProject(false)}
      />
    </div>
  );
}

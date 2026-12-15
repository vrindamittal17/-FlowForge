import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  FolderKanban, FolderCheck, ListChecks, CheckCircle2, Clock3, AlertTriangle, Users, Activity as ActivityIcon, TrendingUp, ArrowRight,
} from 'lucide-react';
import {
  ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend,
} from 'recharts';
import { api, getApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Avatar from '../components/ui/Avatar';
import Badge from '../components/ui/Badge';
import ProgressBar from '../components/ui/ProgressBar';
import { StatSkeletons, SkeletonRow } from '../components/ui/Skeleton';
import { formatDate, timeAgo, isOverdue } from '../utils/format';
import {
  STATUS_LABEL, STATUS_STYLE, STATUS_DOT, PROJECT_STATUS_LABEL, PROJECT_STATUS_STYLE, PRIORITY_LABEL, PRIORITY_STYLE, ACTIVITY_TEXT,
} from '../utils/constants';

interface DashboardData {
  summary: {
    totalProjects: number; activeProjects: number; completedProjects: number; overdueProjects: number;
    totalTasks: number; completedTasks: number; pendingTasks: number; overdueTasks: number;
    teamMembers: number; completionRate: number;
  };
  taskDistribution: { status: string; count: number }[];
  recentProjects: any[];
  upcomingTasks: any[];
  myTasks: any[];
  projectProgress: { _id: string; name: string; status: string; progress: number; tasks: number }[];
  recentActivity: any[];
}

const PIE_COLORS: Record<string, string> = {
  todo: '#94a3b8', in_progress: '#3b82f6', in_review: '#f59e0b', completed: '#10b981',
};

function StatCard({ label, value, icon, tone = 'default', sub }: {
  label: string; value: number | string; icon: React.ReactNode; tone?: 'default' | 'danger' | 'success' | 'warning'; sub?: string;
}) {
  const tones = {
    default: 'bg-brand-50 text-brand-600',
    danger: 'bg-red-50 text-red-600',
    success: 'bg-emerald-50 text-emerald-600',
    warning: 'bg-amber-50 text-amber-600',
  };
  return (
    <div className="card card-pad flex items-start gap-3">
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${tones[tone]}`}>{icon}</div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <p className="text-2xl font-semibold text-slate-900 leading-tight mt-0.5">{value}</p>
        {sub && <p className="text-[11px] text-slate-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/dashboard');
      setData(res.data.data);
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (loading) {
    return (
      <div>
        <PageHeader title="Dashboard" subtitle={`Welcome back${user?.name ? `, ${user.name.split(' ')[0]}` : ''} 👋`} />
        <StatSkeletons n={8} />
        <div className="grid lg:grid-cols-3 gap-4 mt-4">
          <div className="card card-pad lg:col-span-2"><SkeletonRow /><SkeletonRow /><SkeletonRow /></div>
          <div className="card card-pad"><SkeletonRow /><SkeletonRow /></div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <PageHeader title="Dashboard" />
        <div className="card card-pad text-center py-10">
          <p className="text-sm text-red-600 mb-3">{error}</p>
          <button className="btn-primary" onClick={() => void load()}>Try again</button>
        </div>
      </div>
    );
  }

  if (!data) return null;
  const s = data.summary;
  const pieData = data.taskDistribution.filter((d) => d.count > 0).map((d) => ({
    name: STATUS_LABEL[d.status as keyof typeof STATUS_LABEL] ?? d.status,
    value: d.count,
    color: PIE_COLORS[d.status] ?? '#94a3b8',
  }));

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={`Welcome back${user?.name ? `, ${user.name.split(' ')[0]}` : ''} 👋 — here's what's happening across your workspace.`}
      />

      {/* Summary cards — all values come from GET /api/dashboard (real MongoDB aggregation) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Projects" value={s.totalProjects} icon={<FolderKanban className="w-4.5 h-4.5" />} />
        <StatCard label="Active Projects" value={s.activeProjects} icon={<FolderKanban className="w-4.5 h-4.5" />} />
        <StatCard label="Completed Projects" value={s.completedProjects} icon={<FolderCheck className="w-4.5 h-4.5" />} tone="success" />
        <StatCard label="Team Members" value={s.teamMembers} icon={<Users className="w-4.5 h-4.5" />} />
        <StatCard label="Total Tasks" value={s.totalTasks} icon={<ListChecks className="w-4.5 h-4.5" />} />
        <StatCard label="Completed Tasks" value={s.completedTasks} icon={<CheckCircle2 className="w-4.5 h-4.5" />} tone="success" sub={`${s.completionRate}% completion rate`} />
        <StatCard label="Pending Tasks" value={s.pendingTasks} icon={<Clock3 className="w-4.5 h-4.5" />} tone="warning" />
        <StatCard label="Overdue Tasks" value={s.overdueTasks} icon={<AlertTriangle className="w-4.5 h-4.5" />} tone={s.overdueTasks > 0 ? 'danger' : 'default'} />
      </div>

      <div className="grid lg:grid-cols-3 gap-4 mt-4">
        {/* My assigned tasks */}
        <div className="card lg:col-span-2">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-800">My assigned tasks</h2>
            <Link to="/tasks?assignee=me" className="text-xs font-medium text-brand-600 hover:text-brand-700 inline-flex items-center gap-1">
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {data.myTasks.length === 0 ? (
            <EmptyState
              icon={<ListChecks className="w-6 h-6" />}
              title="No tasks assigned to you"
              description="When a manager assigns you a task, it will appear here."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.myTasks.map((t) => (
                <li key={t._id}>
                  <Link to={`/projects/${t.project?._id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50 transition-colors">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT[t.status as keyof typeof STATUS_DOT] ?? 'bg-slate-300'}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-800 truncate">{t.title}</p>
                      <p className="text-xs text-slate-500 truncate">{t.project?.name}</p>
                    </div>
                    <Badge className={PRIORITY_STYLE[t.priority as keyof typeof PRIORITY_STYLE] ?? ''}>{PRIORITY_LABEL[t.priority as keyof typeof PRIORITY_LABEL] ?? t.priority}</Badge>
                    <span className={`text-xs hidden sm:block ${isOverdue(t) ? 'text-red-600 font-medium' : 'text-slate-500'}`}>
                      {t.dueDate ? formatDate(t.dueDate) : 'No due date'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Task distribution chart */}
        <div className="card">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-800">Task distribution</h2>
          </div>
          {pieData.length === 0 ? (
            <EmptyState icon={<TrendingUp className="w-6 h-6" />} title="No tasks yet" description="Create tasks in a project to see the distribution." />
          ) : (
            <div className="p-2">
              <ResponsiveContainer width="100%" height={230}>
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={80} paddingAngle={3} strokeWidth={2}>
                    {pieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                  </Pie>
                  <Tooltip formatter={(value: number, name: string) => [`${value} tasks`, name]} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-4 mt-4">
        {/* Recent projects */}
        <div className="card">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-800">Recent projects</h2>
            <Link to="/projects" className="text-xs font-medium text-brand-600 hover:text-brand-700 inline-flex items-center gap-1">
              All projects <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {data.recentProjects.length === 0 ? (
            <EmptyState icon={<FolderKanban className="w-6 h-6" />} title="No projects yet" description="Create your first project to get started." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.recentProjects.map((p) => (
                <li key={p._id}>
                  <Link to={`/projects/${p._id}`} className="block px-5 py-3 hover:bg-slate-50 transition-colors">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-slate-800 truncate">{p.name}</p>
                      <Badge className={PROJECT_STATUS_STYLE[p.status as keyof typeof PROJECT_STATUS_STYLE] ?? ''}>
                        {PROJECT_STATUS_LABEL[p.status as keyof typeof PROJECT_STATUS_LABEL] ?? p.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Owner: {p.owner?.name} · {p.members?.length ?? 0} member{p.members?.length === 1 ? '' : 's'}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Upcoming deadlines */}
        <div className="card">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-800">Upcoming deadlines (7 days)</h2>
          </div>
          {data.upcomingTasks.length === 0 ? (
            <EmptyState icon={<Clock3 className="w-6 h-6" />} title="Nothing due soon" description="Tasks due in the next 7 days will show up here." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.upcomingTasks.map((t) => (
                <li key={t._id} className="px-5 py-3 flex items-center gap-3">
                  <div className="text-center shrink-0 w-10">
                    <p className="text-lg font-semibold text-slate-800 leading-none">{new Date(t.dueDate).getDate()}</p>
                    <p className="text-[10px] uppercase text-slate-400">{new Date(t.dueDate).toLocaleString('en', { month: 'short' })}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-800 truncate">{t.title}</p>
                    <p className="text-xs text-slate-500 truncate">{t.project?.name}{t.assignee ? ` · ${t.assignee.name}` : ''}</p>
                  </div>
                  <Badge className={PRIORITY_STYLE[t.priority as keyof typeof PRIORITY_STYLE] ?? ''}>{PRIORITY_LABEL[t.priority as keyof typeof PRIORITY_LABEL] ?? t.priority}</Badge>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Activity timeline */}
        <div className="card">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-800">Recent activity</h2>
            <Link to="/activity" className="text-xs font-medium text-brand-600 hover:text-brand-700 inline-flex items-center gap-1">
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {data.recentActivity.length === 0 ? (
            <EmptyState icon={<ActivityIcon className="w-6 h-6" />} title="No activity yet" description="Actions like creating projects and completing tasks will appear here." />
          ) : (
            <ul className="divide-y divide-slate-100 max-h-[360px] overflow-y-auto">
              {data.recentActivity.slice(0, 8).map((a) => {
                const text = ACTIVITY_TEXT[a.action]?.(a.actor?.name ?? 'Someone', a.entityName, a.meta) ?? `${a.action} ${a.entityName}`;
                return (
                  <li key={a._id} className="flex items-start gap-3 px-5 py-3">
                    <Avatar name={a.actor?.name} size="xs" />
                    <div className="min-w-0">
                      <p className="text-[13px] text-slate-700 leading-snug">
                        <span className="font-medium">{a.actor?.name ?? 'Someone'}</span> {text}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">{timeAgo(a.createdAt)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Project progress */}
      <div className="card mt-4">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-800">Project progress</h2>
          <Link to="/analytics" className="text-xs font-medium text-brand-600 hover:text-brand-700 inline-flex items-center gap-1">
            Full analytics <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        {data.projectProgress.length === 0 ? (
          <EmptyState icon={<FolderKanban className="w-6 h-6" />} title="No projects to show" />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-4 p-5">
            {data.projectProgress.map((p) => (
              <Link key={p._id} to={`/projects/${p._id}`} className="block group">
                <div className="flex items-center justify-between mb-1.5">
                  <p className="text-sm font-medium text-slate-700 group-hover:text-brand-700 truncate pr-2">{p.name}</p>
                  <span className="text-xs font-semibold text-slate-500 shrink-0">{p.progress}%</span>
                </div>
                <ProgressBar value={p.progress} />
                <p className="text-[11px] text-slate-400 mt-1">{p.tasks} task{p.tasks === 1 ? '' : 's'}</p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

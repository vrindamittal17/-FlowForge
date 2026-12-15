import { useCallback, useEffect, useState } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
  PieChart, Pie, Cell, Legend, AreaChart, Area, LineChart, Line,
} from 'recharts';
import { BarChart3, TrendingUp, Users as UsersIcon, FolderKanban, AlertTriangle } from 'lucide-react';
import { api, getApiError } from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import ProgressBar from '../components/ui/ProgressBar';
import { StatSkeletons, SkeletonCard } from '../components/ui/Skeleton';
import { STATUS_LABEL, PROJECT_STATUS_LABEL } from '../utils/constants';

interface AnalyticsData {
  projects: { total: number; active: number; completed: number; planning: number; onHold: number; archived: number; overdue: number; completionRate: number; byStatus: Record<string, number> };
  tasks: { total: number; completed: number; pending: number; overdue: number; byStatus: Record<string, number>; byPriority: Record<string, number>; completionTrend: { date: string; completed: number }[] };
  team: { size: number; members: { userId: string; name: string; role: string; total: number; completed: number; inProgress: number; overdue: number }[] };
  perProject: { projectId: string; name: string; status: string; total: number; completed: number; overdue: number; progress: number }[];
}

const CHART = {
  todo: '#94a3b8', in_progress: '#3b82f6', in_review: '#f59e0b', completed: '#10b981',
  low: '#94a3b8', medium: '#0ea5e9', high: '#f97316', urgent: '#ef4444',
  brand: '#6366f1', grid: '#e2e8f0', text: '#64748b',
};

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="card card-pad !py-3.5">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`text-2xl font-semibold mt-0.5 ${tone ?? 'text-slate-900'}`}>{value}</p>
    </div>
  );
}

function ChartCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="card">
      <div className="px-5 py-4 border-b border-slate-200">
        <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

export default function Analytics() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/analytics/overview');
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
        <PageHeader title="Analytics" subtitle="Project, task and team performance from live data." />
        <StatSkeletons n={4} />
        <div className="grid lg:grid-cols-2 gap-4 mt-4"><SkeletonCard className="h-72" /><SkeletonCard className="h-72" /></div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div>
        <PageHeader title="Analytics" />
        <div className="card card-pad text-center py-10">
          <p className="text-sm text-red-600 mb-3">{error ?? 'Could not load analytics.'}</p>
          <button className="btn-primary" onClick={() => void load()}>Try again</button>
        </div>
      </div>
    );
  }

  const statusData = (['todo', 'in_progress', 'in_review', 'completed'] as const).map((s) => ({
    name: STATUS_LABEL[s], value: data.tasks.byStatus[s] ?? 0, color: CHART[s],
  }));
  const priorityData = (['low', 'medium', 'high', 'urgent'] as const).map((p) => ({
    name: p.charAt(0).toUpperCase() + p.slice(1), value: data.tasks.byPriority[p] ?? 0, fill: CHART[p],
  }));
  const projectStatusData = Object.entries(data.projects.byStatus).map(([status, count]) => ({
    name: PROJECT_STATUS_LABEL[status as keyof typeof PROJECT_STATUS_LABEL] ?? status, count,
  }));
  const trendData = data.tasks.completionTrend.map((d) => ({ ...d, label: d.date.slice(5) }));

  const hasTasks = data.tasks.total > 0;

  return (
    <div>
      <PageHeader title="Analytics" subtitle="Real aggregation data — project, task and team performance." />

      {/* Project analytics */}
      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5"><FolderKanban className="w-3.5 h-3.5" /> Project analytics</h2>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Stat label="Total projects" value={data.projects.total} />
        <Stat label="Active" value={data.projects.active} />
        <Stat label="Completed" value={data.projects.completed} />
        <Stat label="Completion rate" value={`${data.projects.completionRate}%`} />
        <Stat label="Overdue projects" value={data.projects.overdue} tone={data.projects.overdue > 0 ? 'text-red-600' : ''} />
      </div>

      {/* Task analytics */}
      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2 mt-6 flex items-center gap-1.5"><BarChart3 className="w-3.5 h-3.5" /> Task analytics</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Total tasks" value={data.tasks.total} />
        <Stat label="Completed" value={data.tasks.completed} tone="text-emerald-600" />
        <Stat label="Pending" value={data.tasks.pending} />
        <Stat label="Overdue" value={data.tasks.overdue} tone={data.tasks.overdue > 0 ? 'text-red-600' : ''} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4 mt-4">
        <ChartCard title="Tasks by status" subtitle="Distribution across the four workflow stages">
          {!hasTasks ? (
            <EmptyState icon={<BarChart3 className="w-6 h-6" />} title="No task data yet" description="Create tasks in your projects to see this chart." />
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={3} strokeWidth={2}>
                  {statusData.map((e, i) => <Cell key={i} fill={e.color} />)}
                </Pie>
                <Tooltip formatter={(v: number, n: string) => [`${v} tasks`, n]} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard title="Tasks by priority" subtitle="How work is prioritised across projects">
          {!hasTasks ? (
            <EmptyState icon={<BarChart3 className="w-6 h-6" />} title="No task data yet" />
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={priorityData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: CHART.text }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: CHART.text }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'rgba(99,102,241,0.06)' }} formatter={(v: number) => [`${v} tasks`, 'Count']} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={48}>
                  {priorityData.map((e, i) => <Cell key={i} fill={e.fill} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard title="Task completion trend" subtitle="Tasks completed per day (last 30 days)">
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={trendData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={CHART.brand} stopOpacity={0.25} />
                  <stop offset="100%" stopColor={CHART.brand} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: CHART.text }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={28} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: CHART.text }} axisLine={false} tickLine={false} />
              <Tooltip labelFormatter={(l) => `Day ${l}`} formatter={(v: number) => [`${v} completed`, 'Tasks']} />
              <Area type="monotone" dataKey="completed" stroke={CHART.brand} strokeWidth={2} fill="url(#trendFill)" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Projects by status" subtitle="Portfolio health at a glance">
          {projectStatusData.length === 0 ? (
            <EmptyState icon={<FolderKanban className="w-6 h-6" />} title="No projects yet" />
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={projectStatusData} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: CHART.text }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={80} tick={{ fontSize: 12, fill: CHART.text }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'rgba(99,102,241,0.06)' }} formatter={(v: number) => [`${v} projects`, 'Count']} />
                <Bar dataKey="count" fill={CHART.brand} radius={[0, 6, 6, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>

      {/* Team analytics */}
      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2 mt-6 flex items-center gap-1.5"><UsersIcon className="w-3.5 h-3.5" /> Team analytics</h2>
      <div className="grid lg:grid-cols-5 gap-4">
        <div className="card lg:col-span-3 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800">Tasks by member</h2>
            <span className="text-xs text-slate-400">{data.team.size} team member{data.team.size === 1 ? '' : 's'}</span>
          </div>
          {data.team.members.length === 0 ? (
            <EmptyState icon={<UsersIcon className="w-6 h-6" />} title="No assigned tasks yet" description="Assign tasks to team members to see contribution analytics." />
          ) : (
            <>
              <div className="p-4 pb-0">
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={data.team.members.slice(0, 8)} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: CHART.text }} axisLine={false} tickLine={false} interval={0} tickFormatter={(n: string) => n.split(' ')[0]} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: CHART.text }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: 'rgba(99,102,241,0.06)' }} />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="completed" name="Completed" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} maxBarSize={36} />
                    <Bar dataKey="inProgress" name="In progress" stackId="a" fill="#3b82f6" maxBarSize={36} />
                    <Bar dataKey="overdue" name="Overdue" stackId="a" fill="#ef4444" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Member</th>
                      <th className="px-4 py-2.5 font-medium text-right">Total</th>
                      <th className="px-4 py-2.5 font-medium text-right">Done</th>
                      <th className="px-4 py-2.5 font-medium text-right">Overdue</th>
                      <th className="px-4 py-2.5 font-medium w-40">Completion</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.team.members.map((m) => {
                      const pct = m.total === 0 ? 0 : Math.round((m.completed / m.total) * 100);
                      return (
                        <tr key={m.userId} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5">
                            <p className="font-medium text-slate-800">{m.name}</p>
                            <p className="text-xs text-slate-400 capitalize">{m.role}</p>
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{m.total}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-emerald-600 font-medium">{m.completed}</td>
                          <td className={`px-4 py-2.5 text-right tabular-nums ${m.overdue > 0 ? 'text-red-600 font-medium' : 'text-slate-400'}`}>{m.overdue}</td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2">
                              <ProgressBar value={pct} className="flex-1" />
                              <span className="text-xs text-slate-500 w-8 text-right">{pct}%</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="card lg:col-span-2 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-800">Project completion</h2>
          </div>
          {data.perProject.length === 0 ? (
            <EmptyState icon={<FolderKanban className="w-6 h-6" />} title="No projects yet" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.perProject.map((p) => (
                <li key={p.projectId} className="px-5 py-3">
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-sm font-medium text-slate-800 truncate pr-2">{p.name}</p>
                    <span className="text-xs font-semibold text-slate-600 shrink-0">{p.progress}%</span>
                  </div>
                  <ProgressBar value={p.progress} />
                  <p className="text-[11px] text-slate-400 mt-1">
                    {p.completed}/{p.total} tasks{p.overdue > 0 ? ` · ${p.overdue} overdue` : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

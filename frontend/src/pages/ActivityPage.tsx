import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity as ActivityIcon } from 'lucide-react';
import { api, getApiError } from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Avatar from '../components/ui/Avatar';
import { SkeletonRow } from '../components/ui/Skeleton';
import { timeAgo } from '../utils/format';
import { ACTIVITY_TEXT } from '../utils/constants';

interface ActivityRow {
  _id: string;
  action: string;
  entityType: string;
  entityName: string;
  meta?: Record<string, any>;
  actor?: { name: string; role: string };
  project?: { _id: string; name: string } | null;
  createdAt: string;
}

export default function ActivityPage() {
  const [items, setItems] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/dashboard/activity?limit=60');
      setItems(res.data.data);
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // group by day
  const groups: { label: string; items: ActivityRow[] }[] = [];
  for (const a of items) {
    const d = new Date(a.createdAt);
    const today = new Date();
    const yesterday = new Date(Date.now() - 86400000);
    const label = d.toDateString() === today.toDateString() ? 'Today'
      : d.toDateString() === yesterday.toDateString() ? 'Yesterday'
      : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
    const g = groups.find((x) => x.label === label);
    if (g) g.items.push(a); else groups.push({ label, items: [a] });
  }

  return (
    <div>
      <PageHeader title="Activity" subtitle="Everything that happened across the projects you can see." />
      {loading ? (
        <div className="card card-pad"><SkeletonRow /><SkeletonRow /><SkeletonRow /><SkeletonRow /></div>
      ) : error ? (
        <div className="card card-pad text-center py-10">
          <p className="text-sm text-red-600 mb-3">{error}</p>
          <button className="btn-primary" onClick={() => void load()}>Try again</button>
        </div>
      ) : items.length === 0 ? (
        <div className="card"><EmptyState icon={<ActivityIcon className="w-6 h-6" />} title="No activity yet" description="Create a project or a task and the timeline will start filling up." /></div>
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <div key={g.label}>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">{g.label}</h2>
              <div className="card divide-y divide-slate-100">
                {g.items.map((a) => {
                  const text = ACTIVITY_TEXT[a.action]?.(a.actor?.name ?? 'Someone', a.entityName, a.meta) ?? `${a.action} ${a.entityName}`;
                  const projId = a.project?._id;
                  return (
                    <div key={a._id} className="flex items-start gap-3 px-5 py-3.5">
                      <Avatar name={a.actor?.name} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-slate-800">
                          <span className="font-medium">{a.actor?.name ?? 'Someone'}</span> {text}
                        </p>
                        {projId && (
                          <Link to={`/projects/${projId}`} className="text-xs font-medium text-brand-600 hover:text-brand-700">
                            {a.project?.name}
                          </Link>
                        )}
                      </div>
                      <span className="text-xs text-slate-400 whitespace-nowrap">{timeAgo(a.createdAt)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

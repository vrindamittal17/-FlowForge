import { FormEvent, useCallback, useEffect, useState } from 'react';
import { UserPlus, Users as UsersIcon, Loader2, Search } from 'lucide-react';
import { api, getApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import PageHeader from '../components/ui/PageHeader';
import Modal from '../components/ui/Modal';
import EmptyState from '../components/ui/EmptyState';
import Badge from '../components/ui/Badge';
import Avatar from '../components/ui/Avatar';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { SkeletonRow } from '../components/ui/Skeleton';
import { ROLE_STYLE } from '../utils/constants';
import { formatDate } from '../utils/format';

interface UserRow {
  _id: string;
  name: string;
  email: string;
  role: 'admin' | 'manager' | 'member';
  title?: string;
  isVerified: boolean;
  createdAt: string;
}

export default function Team() {
  const { user, isAdmin } = useAuth();
  const { success, error: toastError } = useToast();

  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [showInvite, setShowInvite] = useState(false);
  const [inviteForm, setInviteForm] = useState({ name: '', email: '', role: 'member', title: '' });
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const [roleSaving, setRoleSaving] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<UserRow | null>(null);
  const [removing, setRemoving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/users');
      setUsers(res.data.data);
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || (u.title ?? '').toLowerCase().includes(q);
  });

  async function onInvite(e: FormEvent) {
    e.preventDefault();
    setInviteError(null);
    if (inviteForm.name.trim().length < 2) return setInviteError('Please enter the person\'s name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteForm.email.trim())) return setInviteError('Please enter a valid email address.');
    setInviting(true);
    try {
      const res = await api.post('/users/invite', {
        name: inviteForm.name.trim(),
        email: inviteForm.email.trim(),
        role: inviteForm.role,
        title: inviteForm.title.trim(),
      });
      success(res.data?.message ?? 'User added to the workspace.');
      setShowInvite(false);
      setInviteForm({ name: '', email: '', role: 'member', title: '' });
      void load();
    } catch (err) {
      setInviteError(getApiError(err).message);
    } finally {
      setInviting(false);
    }
  }

  async function changeRole(u: UserRow, role: string) {
    setRoleSaving(u._id);
    try {
      await api.patch(`/users/${u._id}/role`, { role });
      success(`${u.name} is now ${role}.`);
      setUsers((prev) => prev.map((x) => (x._id === u._id ? { ...x, role: role as UserRow['role'] } : x)));
    } catch (err) {
      toastError(getApiError(err).message);
    } finally {
      setRoleSaving(null);
    }
  }

  async function removeUser() {
    if (!removeTarget) return;
    setRemoving(true);
    try {
      await api.delete(`/users/${removeTarget._id}`);
      success(`${removeTarget.name} was removed from the workspace.`);
      setUsers((prev) => prev.filter((x) => x._id !== removeTarget._id));
      setRemoveTarget(null);
    } catch (err) {
      toastError(getApiError(err).message);
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Team"
        subtitle="Workspace members, roles and access."
        actions={
          isAdmin && (
            <button className="btn-primary" onClick={() => setShowInvite(true)}>
              <UserPlus className="w-4 h-4" /> Add member
            </button>
          )
        }
      />

      <div className="card p-3 mb-4 flex gap-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input className="input !pl-9" placeholder="Search team members…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search team" />
        </div>
        <span className="ml-auto self-center text-xs text-slate-400 hidden sm:block">{users.length} member{users.length === 1 ? '' : 's'}</span>
      </div>

      {loading ? (
        <div className="card card-pad"><SkeletonRow /><SkeletonRow /><SkeletonRow /></div>
      ) : error ? (
        <div className="card card-pad text-center py-10">
          <p className="text-sm text-red-600 mb-3">{error}</p>
          <button className="btn-primary" onClick={() => void load()}>Try again</button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="card">
          <EmptyState icon={<UsersIcon className="w-6 h-6" />} title="No members found" description={search ? 'Try a different search.' : 'Invite team members to collaborate.'} />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Member</th>
                  <th className="px-4 py-2.5 font-medium hidden md:table-cell">Joined</th>
                  <th className="px-4 py-2.5 font-medium">Role</th>
                  {isAdmin && <th className="px-4 py-2.5 font-medium text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((u) => (
                  <tr key={u._id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={u.name} size="md" />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800 truncate">{u.name} {u._id === user?.id || u._id === user?._id ? <span className="text-xs text-brand-600 font-normal">(you)</span> : null}</p>
                          <p className="text-xs text-slate-500 truncate">{u.email}{u.title ? ` · ${u.title}` : ''}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell text-slate-500 whitespace-nowrap">{formatDate(u.createdAt)}</td>
                    <td className="px-4 py-3">
                      {isAdmin && u._id !== (user?.id ?? user?._id) ? (
                        <div className="inline-flex items-center gap-2">
                          <select
                            className="input !w-auto !py-1 text-xs capitalize"
                            value={u.role}
                            onChange={(e) => void changeRole(u, e.target.value)}
                            disabled={roleSaving === u._id}
                            aria-label={`Role for ${u.name}`}
                          >
                            <option value="admin">Admin</option>
                            <option value="manager">Manager</option>
                            <option value="member">Member</option>
                          </select>
                          {roleSaving === u._id && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />}
                        </div>
                      ) : (
                        <Badge className={`${ROLE_STYLE[u.role]} capitalize`}>{u.role}</Badge>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        {u._id !== (user?.id ?? user?._id) && (
                          <button className="text-xs font-medium text-red-600 hover:text-red-700" onClick={() => setRemoveTarget(u)}>
                            Remove
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card card-pad mt-4">
        <h2 className="text-sm font-semibold text-slate-800 mb-2">Role permissions</h2>
        <div className="grid sm:grid-cols-3 gap-3 text-xs text-slate-600">
          <div className="rounded-lg border border-slate-200 p-3">
            <Badge className={`${ROLE_STYLE.admin} mb-1.5`}>Admin</Badge>
            <p>Manage workspace users and roles, see all projects, remove members, full analytics.</p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <Badge className={`${ROLE_STYLE.manager} mb-1.5`}>Manager</Badge>
            <p>Create and edit projects, manage members, create, assign and delete tasks.</p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <Badge className={`${ROLE_STYLE.member} mb-1.5`}>Member</Badge>
            <p>See projects they belong to or own and their tasks; update status of tasks assigned to them.</p>
          </div>
        </div>
      </div>

      {/* Invite modal */}
      <Modal
        open={showInvite}
        onClose={() => !inviting && setShowInvite(false)}
        title="Add workspace member"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setShowInvite(false)} disabled={inviting}>Cancel</button>
            <button className="btn-primary" onClick={(e) => void onInvite(e as unknown as FormEvent)} disabled={inviting}>
              {inviting && <Loader2 className="w-4 h-4 animate-spin" />} {inviting ? 'Adding…' : 'Add member'}
            </button>
          </>
        }
      >
        <form onSubmit={onInvite} className="space-y-4" noValidate>
          <div>
            <label className="label" htmlFor="i-name">Full name *</label>
            <input id="i-name" className="input" value={inviteForm.name} onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })} disabled={inviting} />
          </div>
          <div>
            <label className="label" htmlFor="i-email">Email *</label>
            <input id="i-email" type="email" className="input" value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} disabled={inviting} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="i-role">Role</label>
              <select id="i-role" className="input" value={inviteForm.role} onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })} disabled={inviting}>
                <option value="member">Member</option>
                <option value="manager">Manager</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="i-title">Job title</label>
              <input id="i-title" className="input" placeholder="e.g. Designer" value={inviteForm.title} onChange={(e) => setInviteForm({ ...inviteForm, title: e.target.value })} disabled={inviting} />
            </div>
          </div>
          <p className="text-xs text-slate-500 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
            The person can set their own password via <span className="font-medium">“Forgot password”</span> on the login page using this email.
          </p>
          {inviteError && <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700" role="alert">{inviteError}</div>}
        </form>
      </Modal>

      <ConfirmDialog
        open={!!removeTarget}
        title={`Remove ${removeTarget?.name}?`}
        message="They will be removed from all projects, their assigned tasks become unassigned, and they will lose access to FlowForge. This cannot be undone."
        confirmLabel={removing ? 'Removing…' : 'Remove member'}
        loading={removing}
        onConfirm={() => void removeUser()}
        onClose={() => setRemoveTarget(null)}
      />
    </div>
  );
}

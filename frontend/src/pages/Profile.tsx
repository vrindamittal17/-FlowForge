import { FormEvent, useEffect, useState } from 'react';
import { Loader2, KeyRound, UserCircle2 } from 'lucide-react';
import { api, getApiError } from '../api/client';
import { useAuth, userId as getUserId } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import PageHeader from '../components/ui/PageHeader';
import Avatar from '../components/ui/Avatar';
import Badge from '../components/ui/Badge';
import { ROLE_STYLE } from '../utils/constants';

export default function Profile() {
  const { user, setUser } = useAuth();
  const { success } = useToast();

  const [name, setName] = useState(user?.name ?? '');
  const [title, setTitle] = useState(user?.title ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    setName(user?.name ?? '');
    setTitle(user?.title ?? '');
  }, [user]);

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setProfileError(null);
    if (name.trim().length < 2) return setProfileError('Name must be at least 2 characters.');
    setSavingProfile(true);
    try {
      const res = await api.patch('/users/me', { name: name.trim(), title: title.trim() });
      success('Profile updated.');
      setUser({ ...(user as any), ...res.data.data });
    } catch (err) {
      setProfileError(getApiError(err).message);
    } finally {
      setSavingProfile(false);
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    if (!currentPassword) return setPasswordError('Please enter your current password.');
    if (newPassword.length < 8) return setPasswordError('New password must be at least 8 characters long.');
    if (newPassword !== confirmPassword) return setPasswordError('New passwords do not match.');
    setSavingPassword(true);
    try {
      await api.post('/users/me/change-password', { currentPassword, newPassword });
      success('Password changed successfully.');
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
    } catch (err) {
      setPasswordError(getApiError(err).message);
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div className="max-w-2xl">
      <PageHeader title="Profile & settings" subtitle="Manage your personal information and password." />

      <div className="card card-pad mb-4 flex items-center gap-4">
        <Avatar name={user?.name} size="lg" />
        <div className="min-w-0">
          <p className="font-semibold text-slate-900 truncate">{user?.name}</p>
          <p className="text-sm text-slate-500 truncate">{user?.email}</p>
          <Badge className={`${ROLE_STYLE[user?.role ?? 'member']} capitalize mt-1`}>{user?.role}</Badge>
        </div>
        <span className="ml-auto text-xs text-slate-400 hidden sm:block">ID: {getUserId(user).slice(-6)}</span>
      </div>

      <form onSubmit={saveProfile} className="card card-pad mb-4 space-y-4" noValidate>
        <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5"><UserCircle2 className="w-4 h-4" /> Personal information</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pf-name" className="label">Full name</label>
            <input id="pf-name" className="input" value={name} onChange={(e) => setName(e.target.value)} disabled={savingProfile} />
          </div>
          <div>
            <label htmlFor="pf-title" className="label">Job title</label>
            <input id="pf-title" className="input" placeholder="e.g. Product Manager" value={title} onChange={(e) => setTitle(e.target.value)} disabled={savingProfile} />
          </div>
        </div>
        <div>
          <label className="label">Email</label>
          <input className="input" value={user?.email ?? ''} disabled />
          <p className="text-xs text-slate-400 mt-1">Email changes are not supported yet.</p>
        </div>
        {profileError && <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700" role="alert">{profileError}</div>}
        <div className="flex justify-end">
          <button type="submit" className="btn-primary" disabled={savingProfile}>
            {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />} {savingProfile ? 'Saving…' : 'Save profile'}
          </button>
        </div>
      </form>

      <form onSubmit={changePassword} className="card card-pad space-y-4" noValidate>
        <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5"><KeyRound className="w-4 h-4" /> Change password</h2>
        <div>
          <label htmlFor="cp-current" className="label">Current password</label>
          <input id="cp-current" type="password" autoComplete="current-password" className="input" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} disabled={savingPassword} />
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cp-new" className="label">New password</label>
            <input id="cp-new" type="password" autoComplete="new-password" className="input" placeholder="Min. 8 characters" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} disabled={savingPassword} />
          </div>
          <div>
            <label htmlFor="cp-confirm" className="label">Confirm new password</label>
            <input id="cp-confirm" type="password" autoComplete="new-password" className="input" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} disabled={savingPassword} />
          </div>
        </div>
        {passwordError && <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700" role="alert">{passwordError}</div>}
        <div className="flex justify-end">
          <button type="submit" className="btn-primary" disabled={savingPassword}>
            {savingPassword && <Loader2 className="w-4 h-4 animate-spin" />} {savingPassword ? 'Updating…' : 'Update password'}
          </button>
        </div>
      </form>
    </div>
  );
}

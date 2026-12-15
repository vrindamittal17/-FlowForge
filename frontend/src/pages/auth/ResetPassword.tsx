import { FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import AuthLayout from './AuthLayout';
import { api } from '../../api/client';
import { getApiError } from '../../utils/errors';
import { useToast } from '../../context/ToastContext';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { success } = useToast();

  const [email, setEmail] = useState(params.get('email') ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError({ message: 'Please enter a valid email address.' });
    if (!/^\d{6}$/.test(code.trim())) return setError({ message: 'The reset code is a 6-digit number.' });
    if (password.length < 8) return setError({ message: 'Password must be at least 8 characters long.' });
    if (password !== confirm) return setError({ message: 'Passwords do not match.' });

    setLoading(true);
    try {
      await api.post('/auth/reset-password', { email: email.trim(), code: code.trim(), password });
      success('Password reset successfully. You can log in now.');
      navigate('/login?reset=1');
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Reset password" subtitle="Enter the code from your email and choose a new password.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} disabled={loading} />
        </div>
        <div>
          <label htmlFor="code" className="label">Reset code</label>
          <input id="code" inputMode="numeric" maxLength={6} className="input tracking-[0.3em] font-semibold" placeholder="123456"
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} disabled={loading} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="password" className="label">New password</label>
            <input id="password" type="password" autoComplete="new-password" className="input" placeholder="Min. 8 characters"
              value={password} onChange={(e) => setPassword(e.target.value)} disabled={loading} />
          </div>
          <div>
            <label htmlFor="confirm" className="label">Confirm password</label>
            <input id="confirm" type="password" autoComplete="new-password" className="input"
              value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={loading} />
          </div>
        </div>
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700" role="alert">
            {error.message}
            {(error.code === 'CODE_EXPIRED' || error.code === 'CODE_INVALID') && (
              <Link to="/forgot-password" className="block mt-1 font-medium underline hover:text-red-800">Request a new code →</Link>
            )}
          </div>
        )}
        <button type="submit" className="btn-primary w-full !py-2.5" disabled={loading}>
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          {loading ? 'Resetting…' : 'Reset password'}
        </button>
      </form>
    </AuthLayout>
  );
}

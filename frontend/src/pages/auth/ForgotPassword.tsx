import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import AuthLayout from './AuthLayout';
import { api } from '../../api/client';
import { getApiError } from '../../utils/errors';
import { useToast } from '../../context/ToastContext';

export default function ForgotPassword() {
  const navigate = useNavigate();
  const { success } = useToast();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Please enter a valid email address.');
    setLoading(true);
    try {
      const res = await api.post('/auth/forgot-password', { email: email.trim() });
      success(res.data?.message ?? 'If that email is registered, a reset code has been sent.');
      navigate(`/reset-password?email=${encodeURIComponent(email.trim())}`);
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Forgot password" subtitle="We'll email you a 6-digit code to reset your password.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" type="email" autoComplete="email" className="input" placeholder="you@company.com"
            value={email} onChange={(e) => setEmail(e.target.value)} disabled={loading} />
        </div>
        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700" role="alert">{error}</div>}
        <button type="submit" className="btn-primary w-full !py-2.5" disabled={loading}>
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          {loading ? 'Sending…' : 'Send reset code'}
        </button>
      </form>
      <p className="mt-5 text-center text-sm text-slate-500">
        Remembered it? <Link to="/login" className="font-medium text-brand-600 hover:text-brand-700">Back to login</Link>
      </p>
    </AuthLayout>
  );
}

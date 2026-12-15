import { FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import AuthLayout from './AuthLayout';
import { useAuth } from '../../context/AuthContext';
import { getApiError } from '../../utils/errors';
import { useToast } from '../../context/ToastContext';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { success, error: toastError } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError({ message: 'Please enter your email and password.' });
      return;
    }
    setLoading(true);
    try {
      const user = await login(email.trim(), password);
      success(`Welcome back, ${user.name.split(' ')[0]}!`);
      navigate('/');
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to continue to your workspace.">
      {params.get('expired') && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">
          Your session expired. Please log in again.
        </div>
      )}
      {(params.get('reset') || params.get('verified')) && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
          {params.get('reset') ? 'Password reset successfully. You can log in now.' : 'Email verified successfully. You can log in now.'}
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" type="email" autoComplete="email" className="input" placeholder="you@company.com"
            value={email} onChange={(e) => setEmail(e.target.value)} disabled={loading} />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="password" className="label !mb-0">Password</label>
            <Link to="/forgot-password" className="text-xs font-medium text-brand-600 hover:text-brand-700">Forgot password?</Link>
          </div>
          <div className="relative">
            <input id="password" type={showPw ? 'text' : 'password'} autoComplete="current-password" className="input pr-10" placeholder="••••••••"
              value={password} onChange={(e) => setPassword(e.target.value)} disabled={loading} />
            <button type="button" onClick={() => setShowPw((s) => !s)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600" aria-label={showPw ? 'Hide password' : 'Show password'}>
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700" role="alert">
            {error.message}
            {error.code === 'EMAIL_NOT_VERIFIED' && (
              <Link to={`/verify?email=${encodeURIComponent(email.trim())}`} className="block mt-1 font-medium underline hover:text-red-800">
                Enter verification code →
              </Link>
            )}
          </div>
        )}

        <button type="submit" className="btn-primary w-full !py-2.5" disabled={loading}>
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          {loading ? 'Logging in…' : 'Log in'}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-slate-500">
        New to FlowForge?{' '}
        <Link to="/register" className="font-medium text-brand-600 hover:text-brand-700">Create an account</Link>
      </p>

      <div className="mt-5 rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-3 text-xs text-slate-500">
        <p className="font-medium text-slate-600 mb-1">Demo accounts (after running the seed script)</p>
        <p>admin@flowforge.dev / Admin@123 · manager@flowforge.dev / Manager@123</p>
        <p>member@flowforge.dev / Member@123</p>
      </div>
    </AuthLayout>
  );
}

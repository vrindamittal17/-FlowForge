import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import AuthLayout from './AuthLayout';
import { api, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';

export default function Register() {
  const navigate = useNavigate();
  const { success, info } = useToast();

  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) return setError({ message: 'Please enter your name (at least 2 characters).' });
    if (companyName.trim().length < 2) return setError({ message: 'Please enter your company name.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError({ message: 'Please enter a valid email address.' });
    if (password.length < 8) return setError({ message: 'Password must be at least 8 characters long.' });
    if (password !== confirm) return setError({ message: 'Passwords do not match.' });

    setLoading(true);
    try {
      const res = await api.post('/auth/register', {
        name: name.trim(),
        companyName: companyName.trim(),
        email: email.trim(),
        password,
      });

      if (res.data?.code === 'REGISTERED_AUTO_VERIFIED') {
        success('Company workspace created. You are its admin. You can log in now.');
        navigate('/login?verified=1');
        return;
      }
      success('Company workspace created! Check your email for the verification code.');
      navigate(`/verify?email=${encodeURIComponent(email.trim())}`);
    } catch (err) {
      const apiError = getApiError(err);
      if (apiError.code === 'EMAIL_UNVERIFIED') {
        info(apiError.message ?? 'Verification code resent — check your inbox.');
        navigate(`/verify?email=${encodeURIComponent(email.trim())}`);
        return;
      }
      setError(apiError);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Create your company workspace" subtitle="Your company gets a private workspace. You’ll be its admin and can invite your team.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="companyName" className="label">Company or workspace name</label>
          <input id="companyName" type="text" autoComplete="organization" className="input" placeholder="Acme Studio"
            value={companyName} onChange={(e) => setCompanyName(e.target.value)} disabled={loading} />
        </div>
        <div>
          <label htmlFor="name" className="label">Your full name</label>
          <input id="name" type="text" autoComplete="name" className="input" placeholder="Ravi Kumar"
            value={name} onChange={(e) => setName(e.target.value)} disabled={loading} />
        </div>
        <div>
          <label htmlFor="email" className="label">Work email</label>
          <input id="email" type="email" autoComplete="email" className="input" placeholder="you@company.com"
            value={email} onChange={(e) => setEmail(e.target.value)} disabled={loading} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="password" className="label">Password</label>
            <div className="relative">
              <input id="password" type={showPw ? 'text' : 'password'} autoComplete="new-password" className="input pr-10" placeholder="Min. 8 characters"
                value={password} onChange={(e) => setPassword(e.target.value)} disabled={loading} />
              <button type="button" onClick={() => setShowPw((s) => !s)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600" aria-label={showPw ? 'Hide password' : 'Show password'}>
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div>
            <label htmlFor="confirm" className="label">Confirm password</label>
            <input id="confirm" type={showPw ? 'text' : 'password'} autoComplete="new-password" className="input" placeholder="Repeat password"
              value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={loading} />
          </div>
        </div>

        <p className="text-xs text-slate-500">After verifying your email, you’ll be the company admin. Invite colleagues from the Team page.</p>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700" role="alert">
            {error.message}
            {error.code === 'EMAIL_IN_USE' && (
              <Link to="/login" className="block mt-1 font-medium underline hover:text-red-800">Go to login →</Link>
            )}
          </div>
        )}

        <button type="submit" className="btn-primary w-full !py-2.5" disabled={loading}>
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          {loading ? 'Creating company workspace…' : 'Create workspace'}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-slate-500">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-brand-600 hover:text-brand-700">Log in</Link>
      </p>
    </AuthLayout>
  );
}

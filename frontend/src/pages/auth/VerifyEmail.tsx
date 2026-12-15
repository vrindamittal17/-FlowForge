import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2, MailCheck, RefreshCw } from 'lucide-react';
import AuthLayout from './AuthLayout';
import { api, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { success, error: toastError } = useToast();

  const [email, setEmail] = useState(params.get('email') ?? '');
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  function setDigit(i: number, v: string) {
    const digit = v.replace(/\D/g, '').slice(-1);
    setDigits((d) => {
      const next = [...d];
      next[i] = digit;
      return next;
    });
    if (digit && i < 5) inputs.current[i + 1]?.focus();
  }

  function onPaste(e: React.ClipboardEvent) {
    const text = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (text.length >= 6) {
      e.preventDefault();
      setDigits(text.split(''));
      inputs.current[5]?.focus();
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const code = digits.join('');
    if (!email.trim()) return setError({ message: 'Please enter your email address.' });
    if (code.length !== 6) return setError({ message: 'Enter all 6 digits of the code.' });

    setLoading(true);
    try {
      const res = await api.post('/auth/verify', { email: email.trim(), code });
      if (res.data?.code === 'ALREADY_VERIFIED') {
        success('Email already verified. Please log in.');
      } else {
        success('Email verified ✓ You can log in now.');
      }
      navigate('/login?verified=1');
    } catch (err) {
      const e = getApiError(err);
      setError(e);
      // CODE_MISSING / CODE_EXPIRED -> nudge toward resend
      if (e.code === 'CODE_MISSING' || e.code === 'CODE_EXPIRED') {
        setDigits(['', '', '', '', '', '']);
      }
    } finally {
      setLoading(false);
    }
  }

  async function resend() {
    setError(null);
    if (!email.trim()) return setError({ message: 'Enter your email first so we know where to send the code.' });
    setResending(true);
    try {
      const res = await api.post('/auth/resend-verification', { email: email.trim() });
      success(res.data?.message ?? 'A new code has been sent. Check your inbox.');
      setCooldown(60);
      setDigits(['', '', '', '', '', '']);
      inputs.current[0]?.focus();
    } catch (err) {
      toastError(getApiError(err).message);
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthLayout title="Verify your email" subtitle="Enter the 6-digit code we emailed you. The code expires in 15 minutes.">
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" type="email" className="input" placeholder="you@company.com"
            value={email} onChange={(e) => setEmail(e.target.value)} disabled={loading} />
        </div>

        <div>
          <span className="label">Verification code</span>
          <div className="flex gap-2 justify-between" onPaste={onPaste}>
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => { inputs.current[i] = el; }}
                inputMode="numeric"
                autoComplete="one-time-code"
                aria-label={`Digit ${i + 1}`}
                className="input !px-0 text-center text-lg font-semibold h-12 w-full max-w-[52px]"
                value={d}
                onChange={(e) => setDigit(i, e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Backspace' && !digits[i] && i > 0) inputs.current[i - 1]?.focus(); }}
                disabled={loading}
              />
            ))}
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700" role="alert">
            {error.message}
            {(error.code === 'CODE_MISSING' || error.code === 'CODE_EXPIRED') && (
              <button type="button" onClick={() => void resend()} className="block mt-1 font-medium underline hover:text-red-800">
                Send me a new code
              </button>
            )}
          </div>
        )}

        <button type="submit" className="btn-primary w-full !py-2.5" disabled={loading}>
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <MailCheck className="w-4 h-4" />}
          {loading ? 'Verifying…' : 'Verify email'}
        </button>

        <div className="flex items-center justify-between text-sm">
          <button type="button" onClick={() => void resend()} disabled={resending || cooldown > 0}
            className="inline-flex items-center gap-1.5 font-medium text-brand-600 hover:text-brand-700 disabled:text-slate-400 disabled:cursor-not-allowed">
            {resending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
          </button>
          <Link to="/login" className="text-slate-500 hover:text-slate-700">Back to login</Link>
        </div>
      </form>
    </AuthLayout>
  );
}

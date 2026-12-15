export default function ProgressBar({ value, className = '' }: { value: number; className?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={`h-1.5 w-full rounded-full bg-slate-200 overflow-hidden ${className}`} role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
      <div
        className={`h-full rounded-full transition-all ${v >= 100 ? 'bg-emerald-500' : v >= 50 ? 'bg-brand-500' : 'bg-brand-400'}`}
        style={{ width: `${v}%` }}
      />
    </div>
  );
}

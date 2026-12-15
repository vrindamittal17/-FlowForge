export function SkeletonCard({ className = 'h-28' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-slate-200/70 ${className}`} />;
}

export function SkeletonRow() {
  return (
    <div className="flex items-center gap-3 py-3 animate-pulse">
      <div className="w-9 h-9 rounded-full bg-slate-200/70" />
      <div className="flex-1 space-y-2">
        <div className="h-3 w-2/5 rounded bg-slate-200/70" />
        <div className="h-3 w-1/4 rounded bg-slate-200/70" />
      </div>
    </div>
  );
}

export function StatSkeletons({ n = 4 }: { n?: number }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: n }).map((_, i) => <SkeletonCard key={i} className="h-[92px]" />)}
    </div>
  );
}

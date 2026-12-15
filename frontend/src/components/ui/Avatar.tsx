import { initials } from '../../utils/format';

const COLORS = [
  'bg-brand-100 text-brand-700', 'bg-emerald-100 text-emerald-700', 'bg-amber-100 text-amber-700',
  'bg-rose-100 text-rose-700', 'bg-sky-100 text-sky-700', 'bg-violet-100 text-violet-700',
];

export default function Avatar({ name, size = 'md' }: { name?: string; size?: 'xs' | 'sm' | 'md' | 'lg' }) {
  const sizes = { xs: 'w-6 h-6 text-[10px]', sm: 'w-7 h-7 text-[11px]', md: 'w-9 h-9 text-xs', lg: 'w-12 h-12 text-sm' };
  const idx = name ? name.split('').reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length : 0;
  return (
    <span className={`inline-flex items-center justify-center rounded-full font-semibold shrink-0 ${sizes[size]} ${COLORS[idx]}`} title={name} aria-hidden>
      {initials(name)}
    </span>
  );
}

export function formatDate(d?: string | Date | null): string {
  if (!d) return '—';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(d?: string | Date | null): string {
  if (!d) return '—';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' + date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

export function timeAgo(d?: string | Date | null): string {
  if (!d) return '—';
  const date = new Date(d);
  const diff = Date.now() - date.getTime();
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  const future = diff < 0;
  const fmt = (n: number, unit: string) => (future ? `in ${n} ${unit}${n === 1 ? '' : 's'}` : `${n} ${unit}${n === 1 ? '' : 's'} ago`);
  if (mins < 1) return future ? 'in a moment' : 'just now';
  if (mins < 60) return fmt(mins, 'min');
  const hours = Math.round(mins / 60);
  if (hours < 24) return fmt(hours, 'hour');
  const days = Math.round(hours / 24);
  if (days < 30) return fmt(days, 'day');
  const months = Math.round(days / 30);
  if (months < 12) return fmt(months, 'month');
  return fmt(Math.round(months / 12), 'year');
}

export function isOverdue(task: { status: string; dueDate?: string | null }): boolean {
  return task.status !== 'completed' && !!task.dueDate && new Date(task.dueDate).getTime() < Date.now();
}

export function initials(name?: string): string {
  if (!name) return '?';
  return name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

export function toDateInput(d?: string | Date | null): string {
  if (!d) return '';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  const tz = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - tz).toISOString().slice(0, 10);
}

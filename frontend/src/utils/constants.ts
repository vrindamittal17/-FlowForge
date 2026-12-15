export const TASK_STATUSES = ['todo', 'in_progress', 'in_review', 'completed'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  in_review: 'In Review',
  completed: 'Completed',
};

export const STATUS_STYLE: Record<TaskStatus, string> = {
  todo: 'bg-slate-100 text-slate-700',
  in_progress: 'bg-blue-100 text-blue-700',
  in_review: 'bg-amber-100 text-amber-700',
  completed: 'bg-emerald-100 text-emerald-700',
};

export const STATUS_DOT: Record<TaskStatus, string> = {
  todo: 'bg-slate-400',
  in_progress: 'bg-blue-500',
  in_review: 'bg-amber-500',
  completed: 'bg-emerald-500',
};

export const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PRIORITY_LABEL: Record<Priority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

export const PRIORITY_STYLE: Record<Priority, string> = {
  low: 'bg-slate-100 text-slate-600',
  medium: 'bg-sky-100 text-sky-700',
  high: 'bg-orange-100 text-orange-700',
  urgent: 'bg-red-100 text-red-700',
};

export const PROJECT_STATUSES = ['planning', 'active', 'on_hold', 'completed', 'archived'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  planning: 'Planning',
  active: 'Active',
  on_hold: 'On Hold',
  completed: 'Completed',
  archived: 'Archived',
};

export const PROJECT_STATUS_STYLE: Record<ProjectStatus, string> = {
  planning: 'bg-violet-100 text-violet-700',
  active: 'bg-brand-100 text-brand-700',
  on_hold: 'bg-amber-100 text-amber-700',
  completed: 'bg-emerald-100 text-emerald-700',
  archived: 'bg-slate-100 text-slate-600',
};

export const ROLE_STYLE: Record<string, string> = {
  admin: 'bg-rose-100 text-rose-700',
  manager: 'bg-brand-100 text-brand-700',
  member: 'bg-slate-100 text-slate-700',
};

export const ACTIVITY_TEXT: Record<string, (name: string, entity: string, meta?: Record<string, any>) => string> = {
  'project.created': (_n, e) => `created project "${e}"`,
  'project.updated': (_n, e) => `updated project "${e}"`,
  'project.deleted': (_n, e) => `deleted project "${e}"`,
  'task.created': (_n, e) => `created task "${e}"`,
  'task.updated': (_n, e) => `updated task "${e}"`,
  'task.assigned': (_n, e) => `assigned task "${e}"`,
  'task.unassigned': (_n, e) => `unassigned task "${e}"`,
  'task.status_changed': (_n, e, m) => `moved "${e}" from ${m?.fromLabel ?? m?.from} to ${m?.toLabel ?? m?.to}`,
  'task.completed': (_n, e) => `completed task "${e}"`,
  'task.deleted': (_n, e) => `deleted task "${e}"`,
  'member.added': (_n, e) => `added ${e} to the project`,
  'member.removed': (_n, e) => `removed ${e} from the project`,
};

import type { BadgeVariant } from '../components/ui';
import type { Task, TaskPriority } from '../types/task';

export const PRIORITY_BADGE_VARIANTS: Record<TaskPriority, BadgeVariant> = {
  low: 'neutral',
  medium: 'secondary',
  high: 'warning',
  urgent: 'danger',
};

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

export function formatDeadline(isoString: string | null): string | null {
  if (!isoString) return null;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeOnly(isoString: string | null): string | null {
  if (!isoString) return null;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function isOverdue(task: Task, now: Date = new Date()): boolean {
  if (task.status !== 'pending' || !task.deadline) return false;
  const date = new Date(task.deadline);
  return !Number.isNaN(date.getTime()) && date.getTime() < now.getTime();
}

export function isDueToday(task: Task, now: Date = new Date()): boolean {
  if (!task.deadline) return false;
  const date = new Date(task.deadline);
  if (Number.isNaN(date.getTime())) return false;
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

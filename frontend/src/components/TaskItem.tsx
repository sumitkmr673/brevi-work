import { useState } from 'react';
import type { Task, TaskCreateInput, TaskPriority } from '../types/task';
import { TaskForm } from './TaskForm';

interface TaskItemProps {
  task: Task;
  onToggleStatus: (task: Task) => Promise<void>;
  onUpdate: (taskId: string, data: TaskCreateInput) => Promise<void>;
  onDelete: (taskId: string) => Promise<void>;
}

const PRIORITY_STYLES: Record<TaskPriority, string> = {
  low: 'bg-slate-100 text-slate-700',
  medium: 'bg-blue-50 text-blue-700',
  high: 'bg-amber-50 text-amber-800',
  urgent: 'bg-red-50 text-red-700',
};

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

function formatDeadline(isoString: string | null): string | null {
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

export function TaskItem({
  task,
  onToggleStatus,
  onUpdate,
  onDelete,
}: TaskItemProps) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const isCompleted = task.status === 'completed';
  const deadlineText = formatDeadline(task.deadline);

  async function handleToggle() {
    setBusy(true);
    try {
      await onToggleStatus(task);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm(`Delete "${task.title}"?`)) return;
    setBusy(true);
    try {
      await onDelete(task.id);
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <li className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <TaskForm
          initialTask={task}
          submitLabel="Save changes"
          onSubmit={async (data) => {
            await onUpdate(task.id, data);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    );
  }

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <input
            type="checkbox"
            checked={isCompleted}
            disabled={busy}
            onChange={handleToggle}
            aria-label={`Mark "${task.title}" as ${isCompleted ? 'pending' : 'completed'}`}
            className="mt-1 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
          />

          <div className="min-w-0">
            <h3
              className={`text-sm font-medium ${
                isCompleted ? 'text-slate-400 line-through' : 'text-slate-900'
              }`}
            >
              {task.title}
            </h3>

            {task.description && (
              <p
                className={`mt-1 whitespace-pre-wrap text-sm ${
                  isCompleted ? 'text-slate-400' : 'text-slate-600'
                }`}
              >
                {task.description}
              </p>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`rounded-full px-2 py-0.5 font-medium capitalize ${PRIORITY_STYLES[task.priority]}`}
              >
                {task.priority}
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
                {formatDuration(task.estimated_minutes)}
              </span>
              {deadlineText && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
                  Due {deadlineText}
                </span>
              )}
              <span
                className={`rounded-full px-2 py-0.5 font-medium capitalize ${
                  isCompleted
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {task.status}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditing(true)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            Edit
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleDelete}
            className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-60"
          >
            Delete
          </button>
        </div>
      </div>
    </li>
  );
}

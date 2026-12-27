import { useState } from 'react';
import type { Task, TaskCreateInput } from '../types/task';
import {
  formatDeadline,
  formatDuration,
  isOverdue,
  PRIORITY_BADGE_VARIANTS,
} from '../lib/taskUtils';
import { TaskForm } from './TaskForm';
import { Badge, Button, Card, Checkbox, cn } from './ui';

interface TaskItemProps {
  task: Task;
  onToggleStatus: (task: Task) => Promise<void>;
  onUpdate: (taskId: string, data: TaskCreateInput) => Promise<void>;
  onDelete: (taskId: string) => Promise<void>;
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
  const overdue = isOverdue(task);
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
      <li>
        <Card>
          <TaskForm
            initialTask={task}
            submitLabel="Save changes"
            onSubmit={async (data) => {
              await onUpdate(task.id, data);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        </Card>
      </li>
    );
  }

  return (
    <li>
      <Card className="transition-colors hover:border-border-strong">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <label className="-m-2 inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center sm:m-0 sm:h-auto sm:w-auto sm:pt-0.5">
              <Checkbox
                checked={isCompleted}
                disabled={busy}
                onChange={handleToggle}
                aria-label={`Mark "${task.title}" as ${isCompleted ? 'pending' : 'completed'}`}
              />
            </label>

            <div className="min-w-0 flex-1">
              <h3
                className={cn(
                  'break-words text-sm font-medium [overflow-wrap:anywhere]',
                  isCompleted ? 'text-fg-muted line-through' : 'text-fg'
                )}
              >
                {task.title}
              </h3>

              {task.description && (
                <p
                  className={cn(
                    'mt-1 whitespace-pre-wrap break-words text-sm [overflow-wrap:anywhere]',
                    isCompleted ? 'text-fg-muted' : 'text-fg-secondary'
                  )}
                >
                  {task.description}
                </p>
              )}

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <Badge
                  variant={PRIORITY_BADGE_VARIANTS[task.priority]}
                  className="capitalize"
                >
                  {task.priority}
                </Badge>
                <Badge variant="neutral">
                  {formatDuration(task.estimated_minutes)}
                </Badge>
                {deadlineText && (
                  <Badge variant={overdue ? 'warning' : 'neutral'}>
                    {overdue ? `Overdue · ${deadlineText}` : `Due ${deadlineText}`}
                  </Badge>
                )}
                <Badge
                  variant={isCompleted ? 'success' : 'neutral'}
                  className="capitalize"
                >
                  {task.status}
                </Badge>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:pl-2">
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={handleDelete}
              className="text-danger hover:bg-danger/10 hover:text-danger"
            >
              Delete
            </Button>
          </div>
        </div>
      </Card>
    </li>
  );
}

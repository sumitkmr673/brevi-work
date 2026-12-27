import { useState, type FormEvent } from 'react';
import type { Task, TaskCreateInput, TaskPriority } from '../types/task';
import { Button, Input, Select, Textarea } from './ui';

interface TaskFormProps {
  initialTask?: Task;
  submitLabel: string;
  onSubmit: (data: TaskCreateInput) => Promise<void>;
  onCancel?: () => void;
}

const PRIORITY_OPTIONS: { value: TaskPriority; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
];

function toDatetimeLocalValue(isoString: string | null): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function TaskForm({
  initialTask,
  submitLabel,
  onSubmit,
  onCancel,
}: TaskFormProps) {
  const [title, setTitle] = useState(initialTask?.title ?? '');
  const [description, setDescription] = useState(initialTask?.description ?? '');
  const [priority, setPriority] = useState<TaskPriority>(
    initialTask?.priority ?? 'medium'
  );
  const [estimatedMinutes, setEstimatedMinutes] = useState(
    initialTask ? String(initialTask.estimated_minutes) : '30'
  );
  const [deadline, setDeadline] = useState(
    toDatetimeLocalValue(initialTask?.deadline ?? null)
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Title is required.');
      return;
    }

    const minutes = Number(estimatedMinutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 14400) {
      setError(
        'Estimated duration must be a whole number between 1 and 14400 minutes.'
      );
      return;
    }

    let deadlineIso: string | null = null;
    if (deadline) {
      const parsed = new Date(deadline);
      if (Number.isNaN(parsed.getTime())) {
        setError('Please enter a valid deadline.');
        return;
      }
      deadlineIso = parsed.toISOString();
    }

    setSubmitting(true);
    try {
      await onSubmit({
        title: trimmedTitle,
        description: description.trim() ? description.trim() : null,
        priority,
        estimated_minutes: minutes,
        deadline: deadlineIso,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save task.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Input
        label="Title *"
        type="text"
        required
        maxLength={200}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="e.g. Draft project proposal"
      />

      <Textarea
        label="Description"
        rows={3}
        maxLength={2000}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Optional details…"
      />

      <div className="grid gap-4 md:grid-cols-3">
        <Select
          label="Priority *"
          value={priority}
          onChange={(e) => setPriority(e.target.value as TaskPriority)}
        >
          {PRIORITY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>

        <Input
          label="Est. minutes *"
          type="number"
          required
          min={1}
          max={14400}
          step={1}
          value={estimatedMinutes}
          onChange={(e) => setEstimatedMinutes(e.target.value)}
        />

        <Input
          label="Deadline"
          type="datetime-local"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
        />
      </div>

      {error && (
        <p className="rounded-control border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Saving…' : submitLabel}
        </Button>
      </div>
    </form>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  createTask,
  deleteTask,
  listTasks,
  updateTask,
} from '../lib/tasksApi';
import type { Task, TaskCreateInput, TaskStatus } from '../types/task';
import { TaskForm } from '../components/TaskForm';
import { TaskItem } from '../components/TaskItem';
import { PageHeader } from '../components/layout';
import { Button, Card, CardHeader, CardTitle, cn } from '../components/ui';

type StatusFilter = 'all' | TaskStatus;

export function HomePage() {
  const { session } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(
    () => searchParams.get('new') === '1'
  );

  const accessToken = session?.access_token;

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setShowCreateForm(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const fetchTasks = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const statusParam = filter === 'all' ? undefined : filter;
      const data = await listTasks(accessToken, statusParam);
      setTasks(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load tasks.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, filter]);

  useEffect(() => {
    void fetchTasks();
  }, [fetchTasks]);

  async function handleCreate(input: TaskCreateInput) {
    if (!accessToken) return;
    const created = await createTask(accessToken, input);
    if (filter === 'all' || filter === created.status) {
      setTasks((prev) => [created, ...prev]);
    }
    setShowCreateForm(false);
  }

  async function handleToggleStatus(task: Task) {
    if (!accessToken) return;
    setError(null);
    const nextStatus: TaskStatus =
      task.status === 'completed' ? 'pending' : 'completed';
    try {
      const updated = await updateTask(accessToken, task.id, {
        status: nextStatus,
      });
      setTasks((prev) => {
        if (filter !== 'all' && updated.status !== filter) {
          return prev.filter((item) => item.id !== updated.id);
        }
        return prev.map((item) => (item.id === updated.id ? updated : item));
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update task status.'
      );
    }
  }

  async function handleUpdate(taskId: string, input: TaskCreateInput) {
    if (!accessToken) return;
    const updated = await updateTask(accessToken, taskId, input);
    setTasks((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  }

  async function handleDelete(taskId: string) {
    if (!accessToken) return;
    setError(null);
    try {
      await deleteTask(accessToken, taskId);
      setTasks((prev) => prev.filter((item) => item.id !== taskId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete task.');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Tasks"
        description="Create, edit, prioritize, and track your tasks."
        actions={
          <Button onClick={() => setShowCreateForm((prev) => !prev)}>
            {showCreateForm ? 'Close form' : 'New task'}
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter tasks by status"
          className="inline-flex w-full rounded-control border border-border bg-surface p-1 sm:w-auto"
        >
          {(['all', 'pending', 'completed'] as StatusFilter[]).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={filter === option}
              onClick={() => setFilter(option)}
              className={cn(
                'min-h-[40px] flex-1 rounded-md px-3 py-1.5 text-sm font-medium capitalize transition-colors sm:min-h-[34px] sm:flex-none',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
                filter === option
                  ? 'bg-primary text-primary-fg'
                  : 'text-fg-muted hover:text-fg'
              )}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      {showCreateForm && (
        <Card>
          <CardHeader>
            <CardTitle>Create task</CardTitle>
          </CardHeader>
          <TaskForm
            submitLabel="Create task"
            onSubmit={handleCreate}
            onCancel={() => setShowCreateForm(false)}
          />
        </Card>
      )}

      {error && (
        <p className="rounded-control border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      {loading ? (
        <p className="py-10 text-center text-secondary">Loading tasks…</p>
      ) : tasks.length === 0 ? (
        <Card className="border-dashed py-10 text-center">
          <p className="text-secondary">
            {filter === 'all'
              ? 'No tasks yet. Create your first task to get started.'
              : `No ${filter} tasks.`}
          </p>
          {filter === 'all' && !showCreateForm && (
            <div className="mt-4">
              <Button onClick={() => setShowCreateForm(true)}>
                Create your first task
              </Button>
            </div>
          )}
        </Card>
      ) : (
        <ul className="space-y-3">
          {tasks.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              onToggleStatus={handleToggleStatus}
              onUpdate={handleUpdate}
              onDelete={handleDelete}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

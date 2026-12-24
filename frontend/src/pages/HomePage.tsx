import { useCallback, useEffect, useState } from 'react';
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

type StatusFilter = 'all' | TaskStatus;

export function HomePage() {
  const { user, session, signOut } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const accessToken = session?.access_token;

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
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            BreviWork Tasks
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Signed in as{' '}
            <span className="font-medium text-slate-900">{user?.email}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={signOut}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          Log out
        </button>
      </header>

      <section className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          {(['all', 'pending', 'completed'] as StatusFilter[]).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setFilter(option)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium capitalize transition ${
                filter === option
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {option}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((prev) => !prev)}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
        >
          {showCreateForm ? 'Close form' : 'New task'}
        </button>
      </section>

      {showCreateForm && (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-base font-medium text-slate-900">
            Create task
          </h2>
          <TaskForm
            submitLabel="Create task"
            onSubmit={handleCreate}
            onCancel={() => setShowCreateForm(false)}
          />
        </section>
      )}

      {error && (
        <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <section className="mt-6">
        {loading ? (
          <p className="py-10 text-center text-sm text-slate-600">
            Loading tasks…
          </p>
        ) : tasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-sm text-slate-600">
              {filter === 'all'
                ? 'No tasks yet. Create your first task to get started.'
                : `No ${filter} tasks.`}
            </p>
          </div>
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
      </section>
    </main>
  );
}

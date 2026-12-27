import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { listTasks } from '../lib/tasksApi';
import {
  computeDailyProgressMetrics,
  getDailySchedule,
  type DailyScheduleResponse,
} from '../lib/schedulingApi';
import {
  formatDeadline,
  formatDuration,
  formatTimeOnly,
  isDueToday,
  isOverdue,
  PRIORITY_BADGE_VARIANTS,
} from '../lib/taskUtils';
import type { Task } from '../types/task';
import { PageHeader, Section } from '../components/layout';
import { Badge, Button, buttonVariants, Card, CardContent, CardHeader, CardTitle } from '../components/ui';

function getDisplayName(email?: string): string {
  if (!email) return '';
  const local = email.split('@')[0]?.trim();
  return local || '';
}

function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function DashboardPage() {
  const { user, session } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [todaySchedule, setTodaySchedule] =
    useState<DailyScheduleResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const accessToken = session?.access_token;

  const fetchTasks = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [data, sched] = await Promise.all([
        listTasks(accessToken),
        getDailySchedule(accessToken, todayIsoDate()).catch(() => null),
      ]);
      setTasks(data);
      setTodaySchedule(sched);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load dashboard data.'
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void fetchTasks();
  }, [fetchTasks]);

  const todayMetrics = useMemo(
    () => (todaySchedule?.available ? computeDailyProgressMetrics(todaySchedule) : null),
    [todaySchedule]
  );

  const now = useMemo(() => new Date(), [tasks]);

  const stats = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === 'completed').length;
    const pending = tasks.filter((t) => t.status === 'pending').length;
    const overdue = tasks.filter((t) => isOverdue(t, now)).length;
    return { total, completed, pending, overdue };
  }, [tasks, now]);

  const dueTodayTasks = useMemo(() => {
    return tasks
      .filter((t) => isDueToday(t, now))
      .sort((a, b) => {
        const at = a.deadline ? new Date(a.deadline).getTime() : 0;
        const bt = b.deadline ? new Date(b.deadline).getTime() : 0;
        return at - bt;
      });
  }, [tasks, now]);

  const upcomingDeadlines = useMemo(() => {
    return tasks
      .filter((t) => t.status === 'pending' && Boolean(t.deadline))
      .sort((a, b) => {
        const at = new Date(a.deadline!).getTime();
        const bt = new Date(b.deadline!).getTime();
        return at - bt;
      })
      .slice(0, 6);
  }, [tasks]);

  const displayName = getDisplayName(user?.email);
  const formattedDate = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="space-y-8">
      <PageHeader
        title={displayName ? `Welcome back, ${displayName}` : 'Welcome back'}
        description={formattedDate}
        actions={
          <Link to="/tasks?new=1" className={buttonVariants()}>
            Add task
          </Link>
        }
      />

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={fetchTasks}>
            Retry
          </Button>
        </div>
      )}

      {/* Overview summary cards */}
      <Section title="Overview">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <p className="text-caption">Total tasks</p>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-fg">
              {loading ? '—' : stats.total}
            </p>
          </Card>
          <Card>
            <p className="text-caption">Completed</p>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-success">
              {loading ? '—' : stats.completed}
            </p>
          </Card>
          <Card>
            <p className="text-caption">Pending</p>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-secondary">
              {loading ? '—' : stats.pending}
            </p>
          </Card>
          <Card>
            <p className="text-caption">Overdue</p>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-warning">
              {loading ? '—' : stats.overdue}
            </p>
          </Card>
        </div>
      </Section>

      {/* Main content grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Today's schedule (2 cols on desktop) */}
        <Section
          title="Today's schedule"
          className="min-w-0 lg:col-span-2"
          actions={
            <Link
              to="/schedule"
              className={buttonVariants({ variant: 'ghost', size: 'sm' })}
            >
              View schedule
            </Link>
          }
        >
          <Card>
            {loading ? (
              <p className="py-6 text-center text-secondary">
                Loading today&apos;s tasks…
              </p>
            ) : (
              <div className="space-y-4">
                {todaySchedule?.available && todayMetrics ? (
                  <div className="space-y-3 rounded-control border border-primary/30 bg-primary/5 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-fg">
                          Saved schedule · {todaySchedule.work_start} –{' '}
                          {todaySchedule.work_end}
                        </p>
                        <p className="mt-0.5 text-caption">
                          {todayMetrics.plannedCompletedCount} of{' '}
                          {todayMetrics.plannedTaskCount} planned completed (
                          {todayMetrics.completionPercent}%) ·{' '}
                          {todayMetrics.completedTodayCount} completed today
                          {todayMetrics.inProgressCount > 0
                            ? ` · ${todayMetrics.inProgressCount} in progress`
                            : ''}
                          {todayMetrics.totalActualMinutes !== null
                            ? ` · ${formatDuration(todayMetrics.totalActualMinutes)} actual recorded`
                            : ''}
                        </p>
                      </div>
                      <Link
                        to="/schedule"
                        className={buttonVariants({
                          variant: 'outline',
                          size: 'sm',
                          className: 'shrink-0 whitespace-nowrap',
                        })}
                      >
                        Open full schedule
                      </Link>
                    </div>
                    <div
                      role="progressbar"
                      aria-valuenow={todayMetrics.completionPercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated"
                    >
                      <div
                        className="h-full rounded-full bg-success transition-all"
                        style={{
                          width: `${Math.min(100, todayMetrics.completionPercent)}%`,
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-dashed border-border bg-surface-elevated/50 px-4 py-3">
                    <div>
                      <p className="text-sm font-medium text-fg">
                        No generated schedule for today yet
                      </p>
                      <p className="mt-0.5 text-caption">
                        Configure your working hours to generate and save
                        today&apos;s recommended schedule.
                      </p>
                    </div>
                    <Link
                      to="/schedule"
                      className={buttonVariants({
                        variant: 'outline',
                        size: 'sm',
                        className: 'shrink-0 whitespace-nowrap',
                      })}
                    >
                      Generate schedule
                    </Link>
                  </div>
                )}

                {dueTodayTasks.length === 0 ? (
                  <div className="py-6 text-center">
                    <p className="text-secondary">No tasks due today.</p>
                    <p className="mt-1 text-caption">
                      Add a deadline for today on a task to see it listed here.
                    </p>
                    <div className="mt-4">
                      <Link
                        to="/tasks?new=1"
                        className={buttonVariants({ variant: 'outline', size: 'sm' })}
                      >
                        Add a task
                      </Link>
                    </div>
                  </div>
                ) : (
                  <ul className="divide-y divide-border">
                    {dueTodayTasks.map((task) => {
                      const dueTime = formatTimeOnly(task.deadline);
                      const completed = task.status === 'completed';
                      return (
                        <li
                          key={task.id}
                          className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                            <span className="shrink-0 whitespace-nowrap text-xs font-medium text-fg-muted sm:w-16">
                              {dueTime ?? '—'}
                            </span>
                            <div className="min-w-0">
                              <p
                                className={
                                  completed
                                    ? 'break-words text-sm text-fg-muted line-through [overflow-wrap:anywhere]'
                                    : 'break-words text-sm font-medium text-fg [overflow-wrap:anywhere]'
                                }
                              >
                                {task.title}
                              </p>
                              <p className="text-caption">
                                {formatDuration(task.estimated_minutes)}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <Badge
                              variant={PRIORITY_BADGE_VARIANTS[task.priority]}
                              className="capitalize"
                            >
                              {task.priority}
                            </Badge>
                            <Badge
                              variant={completed ? 'success' : 'neutral'}
                              className="capitalize"
                            >
                              {task.status}
                            </Badge>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </Card>
        </Section>

        {/* Right column: Quick actions + Assessment prompt */}
        <div className="min-w-0 space-y-6">
          <Section title="Quick actions">
            <Card>
              <div className="flex flex-col gap-2">
                <Link
                  to="/tasks?new=1"
                  className={buttonVariants({ className: 'w-full justify-start' })}
                >
                  Add a task
                </Link>
                <Link
                  to="/tasks"
                  className={buttonVariants({
                    variant: 'outline',
                    className: 'w-full justify-start',
                  })}
                >
                  View all tasks
                </Link>
                <Link
                  to="/schedule"
                  className={buttonVariants({
                    variant: 'outline',
                    className: 'w-full justify-start',
                  })}
                >
                  Open schedule
                </Link>
                <Link
                  to="/assessment"
                  className={buttonVariants({
                    variant: 'secondary',
                    className: 'w-full justify-start',
                  })}
                >
                  Personality assessment
                </Link>
              </div>
            </Card>
          </Section>

          <Card>
            <CardHeader className="mb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm">Personality assessment</CardTitle>
                <Badge variant="neutral">Not started</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-caption">
                Optionally explore your work-style preferences to inform future
                personality-aware scheduling. You can complete this anytime.
              </p>
              <Link
                to="/assessment"
                className={buttonVariants({
                  variant: 'outline',
                  size: 'sm',
                  className: 'w-full',
                })}
              >
                Explore assessment
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Upcoming deadlines */}
      <Section
        title="Upcoming deadlines"
        actions={
          <Link
            to="/tasks"
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
          >
            Manage tasks
          </Link>
        }
      >
        <Card>
          {loading ? (
            <p className="py-6 text-center text-secondary">
              Loading deadlines…
            </p>
          ) : tasks.length === 0 ? (
            <div className="py-6 text-center">
              <p className="text-secondary">No tasks created yet.</p>
              <p className="mt-1 text-caption">
                Create your first task to start tracking priorities and
                deadlines.
              </p>
              <div className="mt-4">
                <Link
                  to="/tasks?new=1"
                  className={buttonVariants({ size: 'sm' })}
                >
                  Create your first task
                </Link>
              </div>
            </div>
          ) : upcomingDeadlines.length === 0 ? (
            <div className="py-6 text-center">
              <p className="text-secondary">No pending tasks with deadlines.</p>
              <p className="mt-1 text-caption">
                Optional deadlines can be added when creating or editing a task.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {upcomingDeadlines.map((task) => {
                const overdue = isOverdue(task, now);
                const deadlineLabel = formatDeadline(task.deadline);
                return (
                  <li
                    key={task.id}
                    className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="break-words text-sm font-medium text-fg [overflow-wrap:anywhere]">
                        {task.title}
                      </p>
                      <p className="text-caption">
                        {formatDuration(task.estimated_minutes)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={PRIORITY_BADGE_VARIANTS[task.priority]}
                        className="capitalize"
                      >
                        {task.priority}
                      </Badge>
                      <Badge variant={overdue ? 'warning' : 'neutral'}>
                        {overdue
                          ? `Overdue · ${deadlineLabel}`
                          : deadlineLabel}
                      </Badge>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </Section>
    </div>
  );
}

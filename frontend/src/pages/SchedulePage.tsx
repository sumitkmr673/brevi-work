import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  computeDailyProgressMetrics,
  generateSchedule,
  getDailySchedule,
  getScheduleHistory,
  updateDailyTaskProgress,
  type DailyScheduleResponse,
  type DailyTaskProgressItem,
  type ProgressStatus,
  type ScheduleBlockKind,
  type ScheduleHistoryItem,
  type UnavailableBlockInput,
} from '../lib/schedulingApi';
import { formatDuration, PRIORITY_BADGE_VARIANTS } from '../lib/taskUtils';
import { PageHeader, Section } from '../components/layout';
import { Badge, Button, buttonVariants, Card, Input } from '../components/ui';

function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1);
  dt.setDate(dt.getDate() + deltaDays);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

function formatTime(iso: string | null): string | null {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return null;
  }
}

const BLOCK_STYLES: Record<ScheduleBlockKind, string> = {
  task: 'border-border bg-surface',
  break: 'border-secondary/35 bg-secondary/5',
  buffer: 'border-primary/35 bg-primary/5',
  unavailable: 'border-border border-dashed bg-surface-elevated/40',
};

const BLOCK_BADGE: Record<
  ScheduleBlockKind,
  { label: string; variant: 'primary' | 'secondary' | 'neutral' }
> = {
  task: { label: 'Task', variant: 'primary' },
  break: { label: 'Break', variant: 'secondary' },
  buffer: { label: 'Buffer', variant: 'secondary' },
  unavailable: { label: 'Unavailable', variant: 'neutral' },
};

const PROGRESS_BADGE: Record<
  ProgressStatus,
  { label: string; variant: 'neutral' | 'secondary' | 'success' | 'warning' }
> = {
  not_started: { label: 'Pending', variant: 'neutral' },
  in_progress: { label: 'In progress', variant: 'secondary' },
  completed: { label: 'Completed', variant: 'success' },
  skipped: { label: 'Skipped', variant: 'warning' },
};

export function SchedulePage() {
  const { session } = useAuth();
  const accessToken = session?.access_token;

  const [scheduleDate, setScheduleDate] = useState(todayIsoDate);
  const [workStart, setWorkStart] = useState('');
  const [workEnd, setWorkEnd] = useState('');
  const [unavailableBlocks, setUnavailableBlocks] = useState<
    UnavailableBlockInput[]
  >([]);
  const [newBlkStart, setNewBlkStart] = useState('');
  const [newBlkEnd, setNewBlkEnd] = useState('');
  const [newBlkLabel, setNewBlkLabel] = useState('');
  const [editingBlkIndex, setEditingBlkIndex] = useState<number | null>(null);

  const [daily, setDaily] = useState<DailyScheduleResponse | null>(null);
  const [history, setHistory] = useState<ScheduleHistoryItem[]>([]);
  const [loadingDay, setLoadingDay] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [actualInputs, setActualInputs] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    if (!accessToken) return;
    try {
      const hist = await getScheduleHistory(accessToken, 14);
      setHistory(hist.items);
    } catch {
      // Non-fatal; primary daily view shows its own errors
    }
  }, [accessToken]);

  const loadDay = useCallback(
    async (targetDate: string) => {
      if (!accessToken) return;
      setLoadingDay(true);
      setError(null);
      setStatusMessage(null);
      try {
        const resp = await getDailySchedule(accessToken, targetDate);
        setDaily(resp);
        if (resp.available) {
          setWorkStart(resp.work_start ?? '');
          setWorkEnd(resp.work_end ?? '');
          setUnavailableBlocks(resp.unavailable_blocks ?? []);
        } else {
          // Keep working hours empty when no schedule exists — never assume an 8h workday.
          setWorkStart('');
          setWorkEnd('');
          setUnavailableBlocks([]);
        }
        const nextActuals: Record<string, string> = {};
        for (const p of resp.progress) {
          if (p.actual_minutes !== null) {
            nextActuals[p.source_task_id] = String(p.actual_minutes);
          }
        }
        setActualInputs(nextActuals);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load schedule for this date.'
        );
      } finally {
        setLoadingDay(false);
      }
    },
    [accessToken]
  );

  useEffect(() => {
    void loadDay(scheduleDate);
  }, [loadDay, scheduleDate]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const progressByTaskId = useMemo(() => {
    const map: Record<string, DailyTaskProgressItem> = {};
    for (const p of daily?.progress ?? []) {
      map[p.source_task_id] = p;
    }
    return map;
  }, [daily]);

  const plannedTaskIds = useMemo(() => {
    const set = new Set<string>();
    for (const blk of daily?.snapshot?.schedule ?? []) {
      if (blk.kind === 'task' && blk.task_id) {
        set.add(blk.task_id);
      }
    }
    return set;
  }, [daily]);

  // Historical / deleted / outside-schedule progress records not shown on planned timeline
  const extraProgressItems = useMemo(() => {
    return (daily?.progress ?? []).filter(
      (p) => !plannedTaskIds.has(p.source_task_id)
    );
  }, [daily, plannedTaskIds]);

  const metrics = useMemo(
    () => (daily ? computeDailyProgressMetrics(daily) : null),
    [daily]
  );

  function handleAddOrSaveUnavailable() {
    setError(null);
    if (!newBlkStart || !newBlkEnd) {
      setError('Enter both start and end times for an unavailable period.');
      return;
    }
    if (newBlkEnd <= newBlkStart) {
      setError('Unavailable period end time must be after start time.');
      return;
    }
    const nextBlock: UnavailableBlockInput = {
      start_time: newBlkStart,
      end_time: newBlkEnd,
      label: newBlkLabel.trim() || 'Unavailable',
    };
    if (editingBlkIndex !== null) {
      setUnavailableBlocks((prev) =>
        prev.map((blk, idx) => (idx === editingBlkIndex ? nextBlock : blk))
      );
      setEditingBlkIndex(null);
    } else {
      setUnavailableBlocks((prev) => [...prev, nextBlock]);
    }
    setNewBlkStart('');
    setNewBlkEnd('');
    setNewBlkLabel('');
  }

  function handleEditUnavailable(index: number) {
    const blk = unavailableBlocks[index];
    if (!blk) return;
    setError(null);
    setNewBlkStart(blk.start_time);
    setNewBlkEnd(blk.end_time);
    setNewBlkLabel(blk.label);
    setEditingBlkIndex(index);
  }

  function handleCancelEditUnavailable() {
    setEditingBlkIndex(null);
    setNewBlkStart('');
    setNewBlkEnd('');
    setNewBlkLabel('');
  }

  function handleRemoveUnavailable(index: number) {
    setUnavailableBlocks((prev) => prev.filter((_, idx) => idx !== index));
    if (editingBlkIndex === index) {
      handleCancelEditUnavailable();
    } else if (editingBlkIndex !== null && index < editingBlkIndex) {
      setEditingBlkIndex(editingBlkIndex - 1);
    }
  }

  async function handleGenerate(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || generating) return;
    setError(null);
    setStatusMessage(null);

    if (!workStart || !workEnd) {
      setError(
        'Please configure both your working day start time and end time before generating a schedule.'
      );
      return;
    }
    if (workEnd <= workStart) {
      setError('Working day end time must be after start time.');
      return;
    }

    if (daily?.available) {
      const confirmed = window.confirm(
        `Regenerate the schedule for ${scheduleDate}? Existing completed and in-progress records will be preserved while pending allocations are recalculated.`
      );
      if (!confirmed) return;
    }

    setGenerating(true);
    try {
      await generateSchedule(accessToken, {
        schedule_date: scheduleDate,
        work_start: workStart,
        work_end: workEnd,
        unavailable_blocks: unavailableBlocks,
      });
      await Promise.all([loadDay(scheduleDate), loadHistory()]);
      setStatusMessage(
        daily?.available
          ? 'Schedule regenerated. Recorded progress was preserved.'
          : 'Schedule generated and saved.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to generate schedule.'
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleProgressUpdate(
    taskId: string,
    nextStatus: ProgressStatus,
    plannedMinutes: number | null,
    outsideSchedule = false
  ) {
    if (!accessToken || busyTaskId) return;
    setError(null);
    setStatusMessage(null);

    const rawActual = actualInputs[taskId]?.trim() ?? '';
    let parsedActual: number | undefined;
    if (rawActual !== '') {
      const n = Number(rawActual);
      if (!Number.isInteger(n) || n <= 0 || n > 14400) {
        setError('Actual minutes must be a whole number between 1 and 14400.');
        return;
      }
      parsedActual = n;
    }

    setBusyTaskId(taskId);
    try {
      await updateDailyTaskProgress(accessToken, scheduleDate, taskId, {
        status: nextStatus,
        actual_minutes: parsedActual ?? null,
        planned_minutes: plannedMinutes,
        completed_outside_schedule: outsideSchedule,
      });
      await Promise.all([loadDay(scheduleDate), loadHistory()]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update task progress.'
      );
    } finally {
      setBusyTaskId(null);
    }
  }

  const snapshot = daily?.snapshot ?? null;

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader
        title="My Schedule"
        description="View saved daily plans, track actual task progress, and review daily completion summaries."
        actions={
          <Link
            to="/tasks"
            className={buttonVariants({
              variant: 'outline',
              size: 'sm',
              className: 'shrink-0 whitespace-nowrap',
            })}
          >
            Manage tasks
          </Link>
        }
      />

      {/* Date navigation bar */}
      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setScheduleDate((d) => shiftIsoDate(d, -1))}
            aria-label="Previous day"
          >
            Previous
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setScheduleDate(todayIsoDate())}
          >
            Today
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setScheduleDate((d) => shiftIsoDate(d, 1))}
            aria-label="Next day"
          >
            Next
          </Button>
        </div>

        <div className="w-full sm:w-auto">
          <Input
            label="Selected date"
            type="date"
            value={scheduleDate}
            onChange={(e) => {
              if (e.target.value) setScheduleDate(e.target.value);
            }}
          />
        </div>
      </Card>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          <span>{error}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => loadDay(scheduleDate)}
          >
            Retry
          </Button>
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="rounded-control border border-success/40 bg-success/10 px-4 py-3 text-sm text-fg"
        >
          {statusMessage}
        </div>
      )}

      {/* Availability configuration / regenerate form */}
      <Card>
        <form onSubmit={handleGenerate} className="space-y-5">
          <div>
            <h2 className="heading-section">Daily Availability</h2>
            <p className="mt-1 text-caption">
              Enter your actual working hours for {scheduleDate}. BreviWork
              never assumes a default workday or schedules outside your
              configured window.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Work start"
              type="time"
              value={workStart}
              onChange={(e) => setWorkStart(e.target.value)}
              required
            />
            <Input
              label="Work end"
              type="time"
              value={workEnd}
              onChange={(e) => setWorkEnd(e.target.value)}
              required
            />
          </div>

          {/* Optional unavailable periods */}
          <div className="space-y-3 rounded-control border border-border bg-surface-elevated/30 p-4">
            <p className="text-sm font-medium text-fg">
              Unavailable periods (optional)
            </p>
            <div className="grid gap-3 sm:grid-cols-4">
              <Input
                label="Start"
                type="time"
                value={newBlkStart}
                onChange={(e) => setNewBlkStart(e.target.value)}
              />
              <Input
                label="End"
                type="time"
                value={newBlkEnd}
                onChange={(e) => setNewBlkEnd(e.target.value)}
              />
              <Input
                label="Label"
                type="text"
                placeholder="e.g. Lunch"
                value={newBlkLabel}
                onChange={(e) => setNewBlkLabel(e.target.value)}
              />
              <div className="flex items-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAddOrSaveUnavailable}
                  className="w-full"
                >
                  {editingBlkIndex !== null ? 'Save block' : 'Add block'}
                </Button>
                {editingBlkIndex !== null && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={handleCancelEditUnavailable}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </div>

            {unavailableBlocks.length > 0 && (
              <ul className="space-y-2 pt-1">
                {unavailableBlocks.map((blk, idx) => (
                  <li
                    key={`${blk.start_time}-${blk.end_time}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm"
                  >
                    <span className="text-fg-secondary">
                      <span className="font-medium text-fg">
                        {blk.start_time} – {blk.end_time}
                      </span>{' '}
                      · {blk.label}
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleEditUnavailable(idx)}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemoveUnavailable(idx)}
                      >
                        Remove
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-fg-muted">
              Recommendations only — regenerating preserves completed and
              in-progress progress records.
            </p>
            <Button type="submit" disabled={generating || loadingDay}>
              {generating
                ? 'Saving...'
                : daily?.available
                  ? 'Regenerate Schedule'
                  : 'Generate Schedule'}
            </Button>
          </div>
        </form>
      </Card>

      {loadingDay ? (
        <Card className="py-10 text-center text-sm text-fg-muted">
          Loading schedule for {scheduleDate}...
        </Card>
      ) : !daily?.available || !snapshot ? (
        <Card className="border-dashed py-10 text-center">
          <h2 className="heading-section">No saved schedule for {scheduleDate}</h2>
          <p className="mx-auto mt-2 max-w-md text-caption">
            Configure your working hours above and click{' '}
            <strong className="text-fg">Generate Schedule</strong> to create and
            save a recommended timeline for this date.
          </p>
        </Card>
      ) : (
        <div className="space-y-8">
          {/* Progress Summary (actual vs planned) */}
          <Section
            title="Daily Progress Summary"
            description={`${scheduleDate} · ${snapshot.work_start} – ${snapshot.work_end} · Planned vs. recorded actual progress`}
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <Card>
                <p className="text-caption">Planned completed</p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-fg">
                  {metrics?.plannedCompletedCount ?? 0} / {metrics?.plannedTaskCount ?? 0}
                </p>
              </Card>
              <Card>
                <p className="text-caption">Completed today</p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-success">
                  {metrics?.completedTodayCount ?? 0}
                </p>
              </Card>
              <Card>
                <p className="text-caption">In progress</p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-secondary">
                  {metrics?.inProgressCount ?? 0}
                </p>
              </Card>
              <Card>
                <p className="text-caption">Completion</p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-primary">
                  {metrics?.completionPercent ?? 0}%
                </p>
              </Card>
              <Card>
                <p className="text-caption">Actual recorded</p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-fg">
                  {metrics && metrics.totalActualMinutes !== null
                    ? formatDuration(metrics.totalActualMinutes)
                    : '—'}
                </p>
              </Card>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-fg-muted">
                <span>
                  Current planned schedule completion ({metrics?.plannedCompletedCount ?? 0} of{' '}
                  {metrics?.plannedTaskCount ?? 0} planned)
                </span>
                <span>{metrics?.completionPercent ?? 0}%</span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={metrics?.completionPercent ?? 0}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated"
              >
                <div
                  className="h-full rounded-full bg-success transition-all"
                  style={{ width: `${Math.min(100, metrics?.completionPercent ?? 0)}%` }}
                />
              </div>
            </div>
          </Section>

          {/* Daily Timeline */}
          <Section
            title="Planned Daily Timeline"
            description="Chronological plan with inline actual progress controls. Presence in the timeline does not mean a task is completed."
          >
            {snapshot.schedule.length === 0 ? (
              <Card className="py-8 text-center text-sm text-fg-secondary">
                No pending tasks were scheduled for this day.
              </Card>
            ) : (
              <div className="space-y-3">
                {snapshot.schedule.map((block, idx) => {
                  const meta = BLOCK_BADGE[block.kind];
                  const progress = block.task_id
                    ? progressByTaskId[block.task_id]
                    : undefined;
                  const pStatus: ProgressStatus = progress?.status ?? 'not_started';
                  const pMeta = PROGRESS_BADGE[pStatus];
                  const isDeleted = Boolean(progress?.is_deleted);
                  const isBusy = Boolean(block.task_id && busyTaskId === block.task_id);
                  const startedTime = formatTime(progress?.started_at ?? null);
                  const completedTime = formatTime(progress?.completed_at ?? null);

                  return (
                    <Card
                      key={`${block.kind}-${block.start_time}-${idx}`}
                      className={`space-y-3 ${BLOCK_STYLES[block.kind]}`}
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="whitespace-nowrap text-sm font-semibold text-fg">
                              {block.start_time} – {block.end_time}
                            </span>
                            <span className="text-xs text-fg-muted">
                              ({formatDuration(block.duration_minutes)} planned)
                            </span>
                            <Badge variant={meta.variant} className="whitespace-nowrap">
                              {meta.label}
                            </Badge>
                            {block.priority && (
                              <Badge
                                variant={PRIORITY_BADGE_VARIANTS[block.priority]}
                                className="capitalize whitespace-nowrap"
                              >
                                {block.priority}
                              </Badge>
                            )}
                            {block.kind === 'task' && (
                              <Badge variant={pMeta.variant} className="whitespace-nowrap">
                                {pMeta.label}
                              </Badge>
                            )}
                            {isDeleted && (
                              <Badge variant="warning" className="whitespace-nowrap">
                                Task deleted
                              </Badge>
                            )}
                            {block.is_overdue && (
                              <Badge variant="danger" className="whitespace-nowrap">
                                Overdue
                              </Badge>
                            )}
                            {!block.is_overdue && block.is_at_risk && (
                              <Badge variant="warning" className="whitespace-nowrap">
                                At risk
                              </Badge>
                            )}
                          </div>
                          <p
                            className={`break-words text-sm font-medium [overflow-wrap:anywhere] ${
                              pStatus === 'completed'
                                ? 'text-fg-muted line-through'
                                : 'text-fg'
                            }`}
                          >
                            {progress?.task_title_snapshot ?? block.title}
                          </p>
                        </div>
                      </div>

                      <p className="text-xs text-fg-secondary">{block.reason}</p>

                      {/* Recorded actual metadata */}
                      {block.kind === 'task' && progress && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-muted">
                          {startedTime && <span>Started {startedTime}</span>}
                          {completedTime && <span>Completed {completedTime}</span>}
                          {progress.actual_minutes !== null && (
                            <span className="font-medium text-fg-secondary">
                              Actual: {formatDuration(progress.actual_minutes)}
                            </span>
                          )}
                          {progress.overrun_minutes !== null &&
                            progress.overrun_minutes > 0 && (
                              <Badge variant="warning" className="whitespace-nowrap">
                                +{formatDuration(progress.overrun_minutes)} over plan
                              </Badge>
                            )}
                        </div>
                      )}

                      {/* Inline progress actions for task blocks */}
                      {block.kind === 'task' && block.task_id && (
                        <div className="flex flex-col gap-2 border-t border-border/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex items-center gap-2">
                            <label
                              htmlFor={`actual-${block.task_id}`}
                              className="whitespace-nowrap text-xs text-fg-muted"
                            >
                              Actual min (optional)
                            </label>
                            <input
                              id={`actual-${block.task_id}`}
                              type="number"
                              min={1}
                              max={14400}
                              disabled={isDeleted || isBusy}
                              value={actualInputs[block.task_id] ?? ''}
                              onChange={(e) =>
                                setActualInputs((prev) => ({
                                  ...prev,
                                  [block.task_id!]: e.target.value,
                                }))
                              }
                              placeholder="—"
                              className="h-8 w-20 rounded-md border border-border bg-surface px-2 text-xs text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-50"
                            />
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {pStatus !== 'in_progress' && pStatus !== 'completed' && (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={isDeleted || isBusy}
                                onClick={() =>
                                  handleProgressUpdate(
                                    block.task_id!,
                                    'in_progress',
                                    block.duration_minutes
                                  )
                                }
                              >
                                Start
                              </Button>
                            )}
                            {pStatus !== 'completed' ? (
                              <Button
                                type="button"
                                size="sm"
                                disabled={isDeleted || isBusy}
                                onClick={() =>
                                  handleProgressUpdate(
                                    block.task_id!,
                                    'completed',
                                    block.duration_minutes
                                  )
                                }
                              >
                                Complete
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isDeleted || isBusy}
                                onClick={() =>
                                  handleProgressUpdate(
                                    block.task_id!,
                                    'in_progress',
                                    block.duration_minutes
                                  )
                                }
                              >
                                Reopen
                              </Button>
                            )}
                            {pStatus !== 'skipped' && pStatus !== 'completed' && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isDeleted || isBusy}
                                onClick={() =>
                                  handleProgressUpdate(
                                    block.task_id!,
                                    'skipped',
                                    block.duration_minutes
                                  )
                                }
                              >
                                Skip
                              </Button>
                            )}
                          </div>
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}
          </Section>

          {/* Historical / Deleted / Outside-schedule progress records */}
          {extraProgressItems.length > 0 && (
            <Section
              title="Additional Recorded Progress"
              description="Progress recorded for tasks outside the current planned timeline (including deleted tasks preserved as historical snapshots)."
            >
              <div className="space-y-3">
                {extraProgressItems.map((prog) => {
                  const pMeta = PROGRESS_BADGE[prog.status];
                  return (
                    <Card key={prog.id} className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="break-words text-sm font-medium text-fg [overflow-wrap:anywhere]">
                          {prog.task_title_snapshot}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Badge variant={pMeta.variant} className="whitespace-nowrap">
                            {pMeta.label}
                          </Badge>
                          {prog.is_deleted && (
                            <Badge variant="warning" className="whitespace-nowrap">
                              Task deleted
                            </Badge>
                          )}
                          {prog.completed_outside_schedule && (
                            <Badge variant="neutral" className="whitespace-nowrap">
                              Outside schedule
                            </Badge>
                          )}
                          {prog.actual_minutes !== null && (
                            <Badge variant="neutral" className="whitespace-nowrap">
                              Actual: {formatDuration(prog.actual_minutes)}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </Section>
          )}

          {/* Unscheduled tasks */}
          {snapshot.unscheduled_tasks.length > 0 && (
            <Section
              title="Unscheduled Tasks"
              description="These tasks could not be placed within your configured working hours. None were removed or reprioritized."
            >
              <div className="space-y-3">
                {snapshot.unscheduled_tasks.map((task) => {
                  const progress = progressByTaskId[task.task_id];
                  const pStatus = progress?.status ?? 'not_started';
                  const isBusy = busyTaskId === task.task_id;
                  const isDeleted = Boolean(progress?.is_deleted);
                  return (
                    <Card
                      key={task.task_id}
                      className="space-y-2 border-warning/40 bg-warning/5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="break-words text-sm font-semibold text-fg [overflow-wrap:anywhere]">
                          {task.title}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Badge
                            variant={PRIORITY_BADGE_VARIANTS[task.priority]}
                            className="capitalize whitespace-nowrap"
                          >
                            {task.priority}
                          </Badge>
                          {task.estimated_minutes !== null && (
                            <Badge variant="neutral" className="whitespace-nowrap">
                              {formatDuration(task.estimated_minutes)}
                            </Badge>
                          )}
                          {task.is_overdue && (
                            <Badge variant="danger" className="whitespace-nowrap">
                              Overdue
                            </Badge>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-fg-secondary">{task.reason}</p>
                      {!isDeleted && pStatus !== 'completed' && (
                        <div className="pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() =>
                              handleProgressUpdate(
                                task.task_id,
                                'completed',
                                task.estimated_minutes,
                                true
                              )
                            }
                          >
                            Mark completed outside schedule
                          </Button>
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            </Section>
          )}

          {/* Context & preferences transparency */}
          <Section title="Scheduling Context & Preferences">
            <Card className="space-y-4">
              {!snapshot.work_preferences_available && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-dashed border-border bg-surface-elevated/40 px-4 py-3">
                  <p className="text-xs text-fg-secondary">
                    No completed Work Preference Analysis found. Complete the
                    assessment so future schedules respect your explicit
                    preferences.
                  </p>
                  <Link
                    to="/assessment"
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    Take assessment
                  </Link>
                </div>
              )}

              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-wide text-fg-muted">
                  Personality Context (Optional Secondary)
                </p>
                <p className="text-sm text-fg-secondary">
                  {snapshot.personality_context.available
                    ? `Provisional code: ${snapshot.personality_context.provisional_code} — `
                    : ''}
                  {snapshot.personality_context.note}
                </p>
              </div>

              {snapshot.applied_preferences.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {snapshot.applied_preferences.map((pref) => (
                    <div
                      key={pref.question_key}
                      className="rounded-md border border-border bg-surface-elevated/30 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-fg">
                          {pref.category}
                        </span>
                        <Badge
                          variant={pref.applied ? 'success' : 'neutral'}
                          className="whitespace-nowrap"
                        >
                          {pref.response !== null ? `${pref.response}/5` : '—'}
                        </Badge>
                      </div>
                      <p className="mt-1 text-fg-muted">{pref.note}</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </Section>
        </div>
      )}

      {/* Recent Schedule History */}
      <Section
        title="Recent Schedule History"
        description="Saved daily snapshots and recorded completion history."
      >
        {history.length === 0 ? (
          <Card className="py-6 text-center text-sm text-fg-muted">
            No saved schedules yet.
          </Card>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {history.map((item) => {
              const active = item.schedule_date === scheduleDate;
              return (
                <button
                  key={item.schedule_date}
                  type="button"
                  onClick={() => setScheduleDate(item.schedule_date)}
                  className={`flex w-full flex-col gap-2 rounded-card border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 ${
                    active
                      ? 'border-primary bg-primary/5'
                      : 'border-border bg-surface hover:bg-surface-elevated'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-fg">
                      {item.schedule_date}
                    </span>
                    <Badge variant="secondary" className="whitespace-nowrap">
                      {item.completion_percent}%
                    </Badge>
                  </div>
                  <p className="text-xs text-fg-secondary">
                    {item.completed_task_count} completed today ·{' '}
                    {item.planned_task_count} planned
                    {item.actual_minutes_recorded !== null
                      ? ` · Actual: ${formatDuration(item.actual_minutes_recorded)}`
                      : ' · Actual: —'}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </Section>
    </div>
  );
}

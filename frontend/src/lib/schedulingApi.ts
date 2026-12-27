import { apiUrl } from './apiConfig';

export type ScheduleBlockKind = 'task' | 'break' | 'buffer' | 'unavailable';

export interface UnavailableBlockInput {
  start_time: string;
  end_time: string;
  label: string;
}

export interface ScheduleGenerateRequest {
  schedule_date: string;
  work_start: string;
  work_end: string;
  unavailable_blocks: UnavailableBlockInput[];
}

export interface ScheduledBlock {
  kind: ScheduleBlockKind;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  task_id: string | null;
  title: string;
  priority: 'low' | 'medium' | 'high' | 'urgent' | null;
  deadline: string | null;
  is_overdue: boolean;
  is_at_risk: boolean;
  reason: string;
}

export interface UnscheduledTaskItem {
  task_id: string;
  title: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  estimated_minutes: number | null;
  deadline: string | null;
  is_overdue: boolean;
  is_at_risk: boolean;
  reason: string;
}

export interface AppliedPreferenceNote {
  question_key: string;
  category: string;
  response: number | null;
  applied: boolean;
  note: string;
}

export interface PersonalityContextSummary {
  available: boolean;
  provisional_code: string | null;
  has_unresolved_dimensions: boolean;
  note: string;
}

export interface ScheduleSummary {
  total_window_minutes: number;
  unavailable_minutes: number;
  buffer_minutes: number;
  break_minutes: number;
  available_minutes: number;
  scheduled_minutes: number;
  remaining_minutes: number;
  scheduled_count: number;
  unscheduled_count: number;
  overdue_count: number;
  at_risk_count: number;
}

export interface ScheduleGenerateResponse {
  generated_at: string;
  schedule_date: string;
  work_start: string;
  work_end: string;
  work_preferences_available: boolean;
  personality_context: PersonalityContextSummary;
  applied_preferences: AppliedPreferenceNote[];
  schedule: ScheduledBlock[];
  unscheduled_tasks: UnscheduledTaskItem[];
  summary: ScheduleSummary;
  notes: string[];
  saved?: boolean;
}

export type ProgressStatus =
  | 'not_started'
  | 'in_progress'
  | 'completed'
  | 'skipped';

export interface ProgressTransitionEvent {
  from?: string | null;
  to: string;
  at: string;
  actual_minutes?: number | null;
}

export interface DailyTaskProgressItem {
  id: string;
  schedule_date: string;
  task_id: string | null;
  source_task_id: string;
  task_title_snapshot: string;
  planned_minutes: number | null;
  status: ProgressStatus;
  actual_minutes: number | null;
  overrun_minutes: number | null;
  started_at: string | null;
  completed_at: string | null;
  completed_outside_schedule: boolean;
  is_deleted: boolean;
  transition_history: ProgressTransitionEvent[];
  updated_at: string;
}

export interface UpdateTaskProgressRequest {
  status: ProgressStatus;
  actual_minutes?: number | null;
  planned_minutes?: number | null;
  completed_outside_schedule?: boolean;
}

export interface DailyScheduleResponse {
  available: boolean;
  schedule_date: string;
  schedule_id: string | null;
  work_start: string | null;
  work_end: string | null;
  unavailable_blocks: UnavailableBlockInput[];
  generated_at: string | null;
  updated_at: string | null;
  snapshot: ScheduleGenerateResponse | null;
  progress: DailyTaskProgressItem[];
  planned_task_count: number;
  completed_task_count: number;
  completion_percent: number;
  total_actual_minutes: number | null;
}

export interface ScheduleHistoryItem {
  schedule_date: string;
  work_start: string;
  work_end: string;
  planned_task_count: number;
  completed_task_count: number;
  in_progress_task_count: number;
  actual_minutes_recorded: number | null;
  completion_percent: number;
  generated_at: string;
}

export interface ScheduleHistoryResponse {
  items: ScheduleHistoryItem[];
}

export interface DailyProgressMetrics {
  plannedTaskCount: number;
  plannedCompletedCount: number;
  completedTodayCount: number;
  inProgressCount: number;
  completionPercent: number;
  totalActualMinutes: number | null;
}

/**
 * Shared metric definitions for SchedulePage and DashboardPage:
 * - plannedTaskCount: tasks in the currently saved/generated schedule
 * - plannedCompletedCount: completed tasks belonging to the current schedule
 * - completedTodayCount: all completed progress records for the date
 *   (including outside-schedule, deleted, or removed-on-regeneration tasks)
 * - completionPercent: plannedCompletedCount / plannedTaskCount * 100 (0 if none planned)
 * - totalActualMinutes: sum of recorded actual minutes (never estimated)
 */
export function computeDailyProgressMetrics(
  daily: DailyScheduleResponse
): DailyProgressMetrics {
  const plannedIds = new Set<string>();
  for (const blk of daily.snapshot?.schedule ?? []) {
    if (blk.kind === 'task' && blk.task_id) {
      plannedIds.add(blk.task_id);
    }
  }

  const completedIds = new Set<string>();
  let inProgressCount = 0;
  for (const p of daily.progress) {
    if (p.status === 'completed') {
      completedIds.add(p.source_task_id);
    } else if (p.status === 'in_progress') {
      inProgressCount += 1;
    }
  }

  let plannedCompletedCount = 0;
  for (const id of plannedIds) {
    if (completedIds.has(id)) {
      plannedCompletedCount += 1;
    }
  }

  const plannedTaskCount = plannedIds.size;
  const completedTodayCount = completedIds.size;
  const completionPercent =
    plannedTaskCount > 0
      ? Math.round((plannedCompletedCount / plannedTaskCount) * 1000) / 10
      : 0;

  return {
    plannedTaskCount,
    plannedCompletedCount,
    completedTodayCount,
    inProgressCount,
    completionPercent,
    totalActualMinutes: daily.total_actual_minutes,
  };
}

async function parseApiError(response: Response): Promise<string> {
  let detail = `Request failed (${response.status})`;
  try {
    const data = await response.json();
    if (typeof data?.detail === 'string') {
      detail = data.detail;
    } else if (Array.isArray(data?.detail) && data.detail.length > 0) {
      detail = data.detail
        .map((item: { msg?: string }) => item.msg ?? 'Validation error')
        .join(', ');
    }
  } catch {
    // ignore parse failure
  }
  return detail;
}

export async function generateSchedule(
  accessToken: string,
  payload: ScheduleGenerateRequest
): Promise<ScheduleGenerateResponse> {
  const response = await fetch(apiUrl('/api/schedule/generate'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }
  return response.json();
}

export async function getDailySchedule(
  accessToken: string,
  scheduleDate: string
): Promise<DailyScheduleResponse> {
  const response = await fetch(
    apiUrl(`/api/schedule?date=${encodeURIComponent(scheduleDate)}`),
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    }
  );
  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }
  return response.json();
}

export async function updateDailyTaskProgress(
  accessToken: string,
  scheduleDate: string,
  taskId: string,
  payload: UpdateTaskProgressRequest
): Promise<DailyTaskProgressItem> {
  const response = await fetch(
    apiUrl(
      `/api/schedule/${encodeURIComponent(scheduleDate)}/progress/${encodeURIComponent(taskId)}`
    ),
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }
  return response.json();
}

export async function getScheduleHistory(
  accessToken: string,
  limit = 14
): Promise<ScheduleHistoryResponse> {
  const response = await fetch(
    apiUrl(`/api/schedule/history?limit=${encodeURIComponent(String(limit))}`),
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    }
  );
  if (!response.ok) {
    throw new Error(await parseApiError(response));
  }
  return response.json();
}

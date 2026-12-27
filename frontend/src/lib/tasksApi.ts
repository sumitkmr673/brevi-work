import { apiUrl } from './apiConfig';
import type {
  Task,
  TaskCreateInput,
  TaskStatus,
  TaskUpdateInput,
} from '../types/task';

async function parseError(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.detail === 'string') return data.detail;
    if (Array.isArray(data?.detail) && data.detail.length > 0) {
      return data.detail
        .map((item: { msg?: string }) => item.msg ?? 'Validation error')
        .join(', ');
    }
  } catch {
    // ignore JSON parse failure
  }
  return `Request failed (${response.status})`;
}

function authHeaders(accessToken: string): HeadersInit {
  return {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };
}

export async function listTasks(
  accessToken: string,
  status?: TaskStatus
): Promise<Task[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const response = await fetch(apiUrl(`/api/tasks${query}`), {
    headers: authHeaders(accessToken),
  });
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return response.json();
}

export async function createTask(
  accessToken: string,
  input: TaskCreateInput
): Promise<Task> {
  const response = await fetch(apiUrl('/api/tasks'), {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return response.json();
}

export async function updateTask(
  accessToken: string,
  taskId: string,
  input: TaskUpdateInput
): Promise<Task> {
  const response = await fetch(apiUrl(`/api/tasks/${encodeURIComponent(taskId)}`), {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return response.json();
}

export async function deleteTask(
  accessToken: string,
  taskId: string
): Promise<void> {
  const response = await fetch(apiUrl(`/api/tasks/${encodeURIComponent(taskId)}`), {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  });
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
}

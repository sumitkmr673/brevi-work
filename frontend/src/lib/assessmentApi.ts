import { apiUrl } from './apiConfig';
import type {
  AssessmentAttemptDetailResponse,
  AssessmentResponseItem,
  AssessmentResultResponse,
  AssessmentStatusResponse,
  AssessmentVersion,
  CompleteAttemptResponse,
  StartAttemptResponse,
} from '../types/assessment';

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

export async function getAssessmentStatus(
  accessToken: string
): Promise<AssessmentStatusResponse> {
  const response = await fetch(apiUrl('/api/assessment/status'), {
    headers: authHeaders(accessToken),
  });
  if (!response.ok) throw new Error(await parseError(response));
  return response.json();
}

export async function startAssessmentAttempt(
  accessToken: string,
  version: AssessmentVersion,
  replaceAttemptId?: string
): Promise<StartAttemptResponse> {
  const response = await fetch(apiUrl('/api/assessment/attempts/start'), {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify({
      version,
      replace_attempt_id: replaceAttemptId ?? null,
    }),
  });
  if (!response.ok) throw new Error(await parseError(response));
  return response.json();
}

export async function upgradeToExtended(
  accessToken: string,
  replaceAttemptId?: string
): Promise<StartAttemptResponse> {
  const response = await fetch(apiUrl('/api/assessment/attempts/upgrade'), {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify({
      replace_attempt_id: replaceAttemptId ?? null,
    }),
  });
  if (!response.ok) throw new Error(await parseError(response));
  return response.json();
}

export async function retakeExtended(
  accessToken: string,
  replaceAttemptId?: string
): Promise<StartAttemptResponse> {
  const response = await fetch(apiUrl('/api/assessment/attempts/retake'), {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify({
      replace_attempt_id: replaceAttemptId ?? null,
    }),
  });
  if (!response.ok) throw new Error(await parseError(response));
  return response.json();
}

export async function getAttemptDetail(
  accessToken: string,
  attemptId: string
): Promise<AssessmentAttemptDetailResponse> {
  const response = await fetch(
    apiUrl(`/api/assessment/attempts/${encodeURIComponent(attemptId)}`),
    { headers: authHeaders(accessToken) }
  );
  if (!response.ok) throw new Error(await parseError(response));
  return response.json();
}

export async function saveAssessmentResponse(
  accessToken: string,
  attemptId: string,
  input: {
    question_id: string;
    question_key: string;
    bank_version_id: string;
    value: number;
    last_question_key?: string;
  }
): Promise<AssessmentResponseItem> {
  const response = await fetch(
    apiUrl(`/api/assessment/attempts/${encodeURIComponent(attemptId)}/responses`),
    {
      method: 'PUT',
      headers: authHeaders(accessToken),
      body: JSON.stringify(input),
    }
  );
  if (!response.ok) throw new Error(await parseError(response));
  return response.json();
}

export async function completeAssessmentAttempt(
  accessToken: string,
  attemptId: string
): Promise<CompleteAttemptResponse> {
  const response = await fetch(
    apiUrl(`/api/assessment/attempts/${encodeURIComponent(attemptId)}/complete`),
    {
      method: 'POST',
      headers: authHeaders(accessToken),
    }
  );
  if (!response.ok) throw new Error(await parseError(response));
  return response.json();
}

export async function abandonAssessmentAttempt(
  accessToken: string,
  attemptId: string
): Promise<{ attempt_id: string; status: string; abandoned_at: string }> {
  const response = await fetch(
    apiUrl(`/api/assessment/attempts/${encodeURIComponent(attemptId)}/abandon`),
    {
      method: 'POST',
      headers: authHeaders(accessToken),
    }
  );
  if (!response.ok) throw new Error(await parseError(response));
  return response.json();
}

export async function getAssessmentResults(
  accessToken: string,
  attemptId: string
): Promise<AssessmentResultResponse> {
  const response = await fetch(
    apiUrl(`/api/assessment/attempts/${encodeURIComponent(attemptId)}/results`),
    { headers: authHeaders(accessToken) }
  );
  if (!response.ok) throw new Error(await parseError(response));
  return response.json();
}

import { apiUrl } from './apiConfig';

export type WorkPreferenceBand = 'lower' | 'neutral' | 'higher' | 'missing';

export interface WorkPreferenceItem {
  question_key: string;
  category: string;
  question: string;
  display_order: number;
  response: number | null;
  interpretation: string;
  preference_band: WorkPreferenceBand;
  overrides_personality_heuristics: boolean;
}

export interface WorkPreferenceSummary {
  higher_count: number;
  neutral_count: number;
  lower_count: number;
  missing_count: number;
  higher_categories: string[];
  neutral_categories: string[];
  lower_categories: string[];
  overview: string;
}

export interface WorkPreferenceAnalysisResponse {
  available: boolean;
  assessment_attempt_id: string | null;
  assessment_version: string | null;
  assessment_type: 'standard' | 'extended' | null;
  completed_at: string | null;
  is_complete: boolean;
  answered_count: number;
  expected_count: number;
  missing_question_keys: string[];
  overrides_personality_heuristics: boolean;
  disclaimer: string;
  summary: WorkPreferenceSummary | null;
  preferences: WorkPreferenceItem[];
}

export async function getWorkPreferences(
  accessToken: string
): Promise<WorkPreferenceAnalysisResponse> {
  const response = await fetch(apiUrl('/api/work-preferences'), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (typeof data?.detail === 'string') {
        detail = data.detail;
      }
    } catch {
      // ignore non-JSON error bodies
    }
    throw new Error(detail);
  }

  return response.json();
}

export type AssessmentVersion = 'standard' | 'extended';

export type AssessmentAttemptStatus = 'in_progress' | 'completed' | 'abandoned';

export type AssessmentDomain = 'EI' | 'SN' | 'TF' | 'JP' | 'WORK_PREF';

export type AssessmentStatus =
  | 'not_started'
  | 'in_progress'
  | 'completed_standard'
  | 'completed_extended';

export interface AssessmentOption {
  id: AssessmentVersion;
  title: string;
  totalQuestions: number;
  personalityQuestions: number;
  perDichotomy: number;
  workPreferenceQuestions: number;
  estimatedMinutes: string;
  summary: string;
  highlights: string[];
}

export interface AssessmentStatusSummary {
  status: AssessmentStatus;
  version?: AssessmentVersion;
  answeredCount?: number;
  totalQuestions?: number;
}

export interface AssessmentBankSummary {
  id: string;
  version_key: string;
  status: string;
  is_active: boolean;
  standard_count: number;
  extended_count: number;
  published_at: string | null;
}

export interface AssessmentAttemptSummary {
  id: string;
  bank_version_id: string;
  version: AssessmentVersion;
  status: AssessmentAttemptStatus;
  source_attempt_id: string | null;
  last_question_key: string | null;
  started_at: string;
  completed_at: string | null;
  abandoned_at: string | null;
  updated_at: string;
}

export interface AssessmentQuestionPublic {
  id: string;
  bank_version_id: string;
  question_key: string;
  domain: AssessmentDomain;
  in_standard: boolean;
  in_extended: boolean;
  display_order: number;
  prompt_text: string;
  wording_version: number;
  scoring_version: number;
}

export interface AssessmentResponseItem {
  id: string;
  attempt_id: string;
  bank_version_id: string;
  question_id: string;
  question_key: string;
  value: number;
  carried_from_attempt_id: string | null;
  answered_at: string;
  updated_at: string;
}

export interface AssessmentStatusResponse {
  status: AssessmentStatus;
  active_bank: AssessmentBankSummary | null;
  in_progress_attempt: AssessmentAttemptSummary | null;
  answered_count: number;
  total_questions: number;
  latest_completed_standard: AssessmentAttemptSummary | null;
  latest_completed_extended: AssessmentAttemptSummary | null;
  history: AssessmentAttemptSummary[];
}

export interface AssessmentAttemptDetailResponse {
  attempt: AssessmentAttemptSummary;
  questions: AssessmentQuestionPublic[];
  responses: AssessmentResponseItem[];
  answered_count: number;
  total_questions: number;
}

export interface StartAttemptResponse {
  attempt_id: string;
  bank_version_id: string;
  version: AssessmentVersion;
  status: AssessmentAttemptStatus;
  started_at: string;
  carried_over_count?: number;
  total_questions?: number;
  remaining_count?: number;
  source_attempt_id?: string | null;
  replaced_attempt_id?: string | null;
}

export interface CompleteAttemptResponse {
  completed: boolean;
  attempt_id: string;
  version: AssessmentVersion;
  status: AssessmentAttemptStatus;
  completed_at: string | null;
  answered_count: number;
  total_questions: number;
  missing_question_keys: string[];
}

export interface DichotomyScore {
  domain: 'EI' | 'SN' | 'TF' | 'JP';
  first_pole: string;
  second_pole: string;
  raw_sum: number;
  item_count: number;
  normalized_score: number;
  leaning: string | null;
  is_near_tie: boolean;
  near_tie_threshold: number;
}

export interface WorkPreferenceResult {
  question_key: string;
  label: string;
  value: number;
  strength: 'low' | 'neutral' | 'high';
  overrides_personality_heuristics: boolean;
}

export interface AssessmentResultResponse {
  attempt: AssessmentAttemptSummary;
  provisional_code: string;
  has_unresolved_dimensions: boolean;
  near_tie_threshold: number;
  is_provisional: boolean;
  is_validated: boolean;
  disclaimer: string;
  dichotomies: DichotomyScore[];
  work_preferences: WorkPreferenceResult[];
}

export const ASSESSMENT_OPTIONS: AssessmentOption[] = [
  {
    id: 'standard',
    title: 'Standard Assessment',
    totalQuestions: 40,
    personalityQuestions: 32,
    perDichotomy: 8,
    workPreferenceQuestions: 8,
    estimatedMinutes: '8–12 minutes (provisional; subject to pilot testing)',
    summary:
      'Suitable for users who want a shorter assessment covering all four dichotomies and work preferences.',
    highlights: [
      '40 questions total',
      '32 personality questions (8 per dichotomy)',
      '8 work-preference questions',
    ],
  },
  {
    id: 'extended',
    title: 'Extended Assessment',
    totalQuestions: 80,
    personalityQuestions: 72,
    perDichotomy: 18,
    workPreferenceQuestions: 8,
    estimatedMinutes: '15–20 minutes (provisional; subject to pilot testing)',
    summary:
      'Provides a longer set of independently developed statements alongside the same work-preference section.',
    highlights: [
      '80 questions total',
      '72 personality questions (18 per dichotomy)',
      'The same 8 work-preference questions',
    ],
  },
];

export const RESPONSE_SCALE = [
  { value: 1, label: 'Strongly disagree' },
  { value: 2, label: 'Disagree' },
  { value: 3, label: 'Neither agree nor disagree' },
  { value: 4, label: 'Agree' },
  { value: 5, label: 'Strongly agree' },
] as const;

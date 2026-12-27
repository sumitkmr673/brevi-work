import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  abandonAssessmentAttempt,
  completeAssessmentAttempt,
  getAttemptDetail,
  saveAssessmentResponse,
} from '../lib/assessmentApi';
import {
  RESPONSE_SCALE,
  type AssessmentQuestionPublic,
} from '../types/assessment';
import { PageHeader } from '../components/layout';
import { Badge, Button, buttonVariants, Card, Modal } from '../components/ui';

const DOMAIN_LABELS: Record<AssessmentQuestionPublic['domain'], string> = {
  EI: 'Energy & Orientation (E–I)',
  SN: 'Information Focus (S–N)',
  TF: 'Decision Basis (T–F)',
  JP: 'Structure & Flexibility (J–P)',
  WORK_PREF: 'Work Preferences',
};

export function AssessmentRunnerPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const { session } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<AssessmentQuestionPublic[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [missingKeys, setMissingKeys] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [abandonOpen, setAbandonOpen] = useState(false);
  const [abandoning, setAbandoning] = useState(false);
  const [version, setVersion] = useState<'standard' | 'extended'>('standard');

  const accessToken = session?.access_token;

  useEffect(() => {
    if (!accessToken || !attemptId) return;
    let active = true;
    setLoading(true);
    setLoadError(null);

    getAttemptDetail(accessToken, attemptId)
      .then((detail) => {
        if (!active) return;
        if (detail.attempt.status === 'completed') {
          navigate(`/assessment/results/${attemptId}`, { replace: true });
          return;
        }
        if (detail.attempt.status === 'abandoned') {
          setLoadError('This assessment attempt has been abandoned.');
          setLoading(false);
          return;
        }

        setVersion(detail.attempt.version);
        setQuestions(detail.questions);

        const initialAnswers: Record<string, number> = {};
        for (const r of detail.responses) {
          initialAnswers[r.question_key] = r.value;
        }
        setAnswers(initialAnswers);

        // Resume at last_question_key if available, else first unanswered question
        const lastIdx = detail.attempt.last_question_key
          ? detail.questions.findIndex(
              (q) => q.question_key === detail.attempt.last_question_key
            )
          : -1;
        if (lastIdx >= 0) {
          setCurrentIndex(lastIdx);
        } else {
          const firstUnanswered = detail.questions.findIndex(
            (q) => !(q.question_key in initialAnswers)
          );
          setCurrentIndex(firstUnanswered >= 0 ? firstUnanswered : 0);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to load assessment.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, attemptId, navigate]);

  const currentQuestion = questions[currentIndex];
  const answeredCount = useMemo(() => Object.keys(answers).length, [answers]);
  const progressPercent =
    questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

  async function handleSelectValue(value: number) {
    if (!accessToken || !attemptId || !currentQuestion) return;
    setSaveError(null);

    const key = currentQuestion.question_key;
    const prevValue = answers[key];
    setAnswers((prev) => ({ ...prev, [key]: value }));
    setMissingKeys((prev) => prev.filter((k) => k !== key));
    setSavingKey(key);

    try {
      await saveAssessmentResponse(accessToken, attemptId, {
        question_id: currentQuestion.id,
        question_key: key,
        bank_version_id: currentQuestion.bank_version_id,
        value,
        last_question_key: key,
      });
    } catch (err) {
      // Revert optimistic value on failure so UI stays truthful
      setAnswers((prev) => {
        const next = { ...prev };
        if (prevValue === undefined) delete next[key];
        else next[key] = prevValue;
        return next;
      });
      setSaveError(err instanceof Error ? err.message : 'Failed to save response.');
    } finally {
      setSavingKey(null);
    }
  }

  async function handleComplete() {
    if (!accessToken || !attemptId || submitting) return;
    setSaveError(null);

    const localMissing = questions
      .filter((q) => answers[q.question_key] === undefined)
      .map((q) => q.question_key);

    if (localMissing.length > 0) {
      setMissingKeys(localMissing);
      const firstMissingIdx = questions.findIndex(
        (q) => q.question_key === localMissing[0]
      );
      if (firstMissingIdx >= 0) setCurrentIndex(firstMissingIdx);
      setSaveError(
        `Please answer all remaining questions (${localMissing.length} unanswered). Unanswered items are never treated as neutral.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await completeAssessmentAttempt(accessToken, attemptId);
      if (!result.completed) {
        setMissingKeys(result.missing_question_keys);
        const firstIdx = questions.findIndex(
          (q) => q.question_key === result.missing_question_keys[0]
        );
        if (firstIdx >= 0) setCurrentIndex(firstIdx);
        setSaveError(
          `Cannot complete yet: ${result.missing_question_keys.length} question(s) still unanswered.`
        );
        return;
      }
      navigate(`/assessment/results/${attemptId}`, { replace: true });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to complete assessment.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAbandon() {
    if (!accessToken || !attemptId || abandoning) return;
    setAbandoning(true);
    try {
      await abandonAssessmentAttempt(accessToken, attemptId);
      navigate('/assessment', { replace: true });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to abandon assessment.');
      setAbandonOpen(false);
    } finally {
      setAbandoning(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl py-12 text-center text-sm text-fg-muted">
        Loading assessment...
      </div>
    );
  }

  if (loadError || !currentQuestion) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <PageHeader title="Assessment unavailable" />
        <Card className="space-y-4">
          <p className="text-sm text-fg-secondary">
            {loadError ?? 'No questions were found for this assessment attempt.'}
          </p>
          <Link to="/assessment" className={buttonVariants({ variant: 'outline' })}>
            Back to Assessment
          </Link>
        </Card>
      </div>
    );
  }

  const currentAnswer = answers[currentQuestion.question_key];
  const isLast = currentIndex === questions.length - 1;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={version === 'extended' ? 'Extended Assessment' : 'Standard Assessment'}
        description="Exploratory, unvalidated preference questionnaire — not the official MBTI."
        actions={
          <div className="flex items-center gap-2">
            <Badge variant="secondary">
              {answeredCount} / {questions.length}
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAbandonOpen(true)}
            >
              Abandon
            </Button>
          </div>
        }
      />

      {/* Progress bar */}
      <div className="space-y-1.5">
        <div className="flex justify-between text-xs text-fg-muted">
          <span>
            Question {currentIndex + 1} of {questions.length}
          </span>
          <span>{progressPercent}% answered</span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated"
        >
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Active question card */}
      <Card className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="neutral">
            {DOMAIN_LABELS[currentQuestion.domain]}
          </Badge>
          {savingKey === currentQuestion.question_key && (
            <span className="text-xs text-fg-muted">Saving...</span>
          )}
        </div>

        <p className="text-lg font-medium leading-relaxed text-fg sm:text-xl">
          {currentQuestion.prompt_text}
        </p>

        <div
          role="radiogroup"
          aria-label="Response scale"
          className="grid gap-2.5"
        >
          {RESPONSE_SCALE.map((option) => {
            const selected = currentAnswer === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => handleSelectValue(option.value)}
                className={`flex min-h-[44px] w-full items-center gap-3 rounded-control border px-4 py-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  selected
                    ? 'border-primary bg-primary/10 font-medium text-fg'
                    : 'border-border bg-surface hover:bg-surface-elevated text-fg-secondary'
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${
                    selected
                      ? 'border-primary bg-primary text-white'
                      : 'border-border text-fg-muted'
                  }`}
                >
                  {option.value}
                </span>
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>

        {saveError && (
          <div
            role="alert"
            className="rounded-control border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
          >
            {saveError}
          </div>
        )}

        <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
          <Button
            variant="outline"
            disabled={currentIndex === 0}
            onClick={() => setCurrentIndex((idx) => Math.max(0, idx - 1))}
            className="w-full sm:w-auto"
          >
            Previous
          </Button>

          <div className="flex flex-col gap-2 sm:flex-row">
            {!isLast && (
              <Button
                variant="secondary"
                onClick={() =>
                  setCurrentIndex((idx) =>
                    Math.min(questions.length - 1, idx + 1)
                  )
                }
                className="w-full sm:w-auto"
              >
                Next
              </Button>
            )}
            <Button
              onClick={handleComplete}
              disabled={submitting}
              className="w-full sm:w-auto"
            >
              {submitting ? 'Completing...' : 'Complete Assessment'}
            </Button>
          </div>
        </div>
      </Card>

      {/* Question jump grid */}
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium text-fg">Question navigator</h2>
          <span className="text-xs text-fg-muted">
            {questions.length - answeredCount} unanswered
          </span>
        </div>
        <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-10">
          {questions.map((q, idx) => {
            const isAnswered = answers[q.question_key] !== undefined;
            const isMissing = missingKeys.includes(q.question_key);
            const isActive = idx === currentIndex;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                aria-label={`Go to question ${idx + 1}${isAnswered ? ' (answered)' : ' (unanswered)'}`}
                className={`flex h-9 w-full items-center justify-center rounded-md border text-xs font-medium transition-colors ${
                  isActive
                    ? 'border-primary bg-primary text-white'
                    : isMissing
                      ? 'border-danger/60 bg-danger/10 text-danger'
                      : isAnswered
                        ? 'border-success/40 bg-success/10 text-fg'
                        : 'border-border bg-surface text-fg-muted hover:bg-surface-elevated'
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Abandon confirmation modal */}
      <Modal
        open={abandonOpen}
        onClose={() => setAbandonOpen(false)}
        title="Abandon this assessment?"
      >
        <div className="space-y-4">
          <p className="text-sm text-fg-secondary">
            Your in-progress attempt will be marked as abandoned and will not
            replace any previously completed assessment results. You can start a
            new attempt later.
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              onClick={() => setAbandonOpen(false)}
              disabled={abandoning}
            >
              Keep going
            </Button>
            <Button
              variant="destructive"
              onClick={handleAbandon}
              disabled={abandoning}
            >
              {abandoning ? 'Abandoning...' : 'Abandon attempt'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

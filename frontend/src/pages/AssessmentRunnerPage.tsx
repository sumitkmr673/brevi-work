import { useEffect, useMemo, useRef, useState } from 'react';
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

const GROUP_SIZE = 10;

export function AssessmentRunnerPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const { session } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<AssessmentQuestionPublic[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [expandedGroupIndex, setExpandedGroupIndex] = useState<number | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [missingKeys, setMissingKeys] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [abandonOpen, setAbandonOpen] = useState(false);
  const [abandoning, setAbandoning] = useState(false);
  const [version, setVersion] = useState<'standard' | 'extended'>('standard');

  const isSavingRef = useRef(false);
  const currentIndexRef = useRef(0);
  currentIndexRef.current = currentIndex;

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

  const groups = useMemo(() => {
    const result: { index: number; start: number; end: number; label: string }[] = [];
    for (let start = 0; start < questions.length; start += GROUP_SIZE) {
      const end = Math.min(start + GROUP_SIZE, questions.length);
      result.push({
        index: result.length,
        start,
        end,
        label: `${start + 1}–${end}`,
      });
    }
    return result;
  }, [questions.length]);

  const activeGroupIndex = Math.floor(currentIndex / GROUP_SIZE);
  const expandedGroup =
    expandedGroupIndex !== null ? groups[expandedGroupIndex] ?? null : null;

  async function handleSelectValue(value: number) {
    if (!accessToken || !attemptId || !currentQuestion) return;
    if (isSavingRef.current || submitting || abandoning) return;

    isSavingRef.current = true;
    setSaveError(null);

    const activeIndex = currentIndex;
    const key = currentQuestion.question_key;
    setSavingKey(key);

    try {
      await saveAssessmentResponse(accessToken, attemptId, {
        question_id: currentQuestion.id,
        question_key: key,
        bank_version_id: currentQuestion.bank_version_id,
        value,
        last_question_key: key,
      });

      setAnswers((prev) => ({ ...prev, [key]: value }));
      setMissingKeys((prev) => prev.filter((k) => k !== key));

      if (
        currentIndexRef.current === activeIndex &&
        activeIndex < questions.length - 1
      ) {
        const nextIndex = activeIndex + 1;
        const currentGroup = Math.floor(activeIndex / GROUP_SIZE);
        const nextGroup = Math.floor(nextIndex / GROUP_SIZE);
        setCurrentIndex(nextIndex);
        if (nextGroup !== currentGroup) {
          setExpandedGroupIndex(nextGroup);
        }
      }
    } catch (err) {
      // Do not update answers or advance on failure so UI and progress stay truthful
      setSaveError(err instanceof Error ? err.message : 'Failed to save response.');
    } finally {
      isSavingRef.current = false;
      setSavingKey(null);
    }
  }

  async function handleComplete() {
    if (!accessToken || !attemptId || submitting || isSavingRef.current) return;
    setSaveError(null);

    const localMissing = questions
      .filter((q) => answers[q.question_key] === undefined)
      .map((q) => q.question_key);

    if (localMissing.length > 0) {
      setMissingKeys(localMissing);
      const firstMissingIdx = questions.findIndex(
        (q) => q.question_key === localMissing[0]
      );
      if (firstMissingIdx >= 0) {
        setCurrentIndex(firstMissingIdx);
        setExpandedGroupIndex(Math.floor(firstMissingIdx / GROUP_SIZE));
      }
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
        if (firstIdx >= 0) {
          setCurrentIndex(firstIdx);
          setExpandedGroupIndex(Math.floor(firstIdx / GROUP_SIZE));
        }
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
        <div className="flex justify-end text-xs text-fg-muted">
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
        {savingKey === currentQuestion.question_key && (
          <div className="flex justify-end">
            <span className="text-xs text-fg-muted">Saving...</span>
          </div>
        )}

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
            const isSaving = savingKey !== null;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={isSaving || submitting || abandoning}
                onClick={() => handleSelectValue(option.value)}
                className={`flex min-h-[44px] w-full items-center gap-3 rounded-control border px-4 py-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-70 ${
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
                disabled={
                  currentAnswer === undefined &&
                  answers[questions[currentIndex + 1]?.question_key] === undefined
                }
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
              disabled={submitting || savingKey !== null}
              className="w-full sm:w-auto"
            >
              {submitting ? 'Completing...' : 'Complete Assessment'}
            </Button>
          </div>
        </div>
      </Card>

      {/* Grouped question navigator */}
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium text-fg">Question navigator</h2>
          <span className="text-xs text-fg-muted">
            {questions.length - answeredCount} unanswered
          </span>
        </div>

        <div
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
          role="group"
          aria-label="Question groups"
        >
          {groups.map((group) => {
            const groupQuestions = questions.slice(group.start, group.end);
            const groupAnsweredCount = groupQuestions.filter(
              (q) => answers[q.question_key] !== undefined
            ).length;
            const groupHasMissing = groupQuestions.some((q) =>
              missingKeys.includes(q.question_key)
            );
            const groupComplete =
              groupQuestions.length > 0 &&
              groupAnsweredCount === groupQuestions.length;
            const isExpanded = expandedGroupIndex === group.index;
            const containsCurrent = activeGroupIndex === group.index;

            return (
              <button
                key={group.label}
                type="button"
                aria-expanded={isExpanded}
                aria-label={`Questions ${group.label}, ${groupAnsweredCount} of ${groupQuestions.length} answered`}
                onClick={() =>
                  setExpandedGroupIndex((prev) =>
                    prev === group.index ? null : group.index
                  )
                }
                className={`flex min-h-[44px] items-center justify-between gap-2 rounded-control border px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isExpanded
                    ? 'border-primary bg-primary text-white'
                    : groupHasMissing
                      ? 'border-danger/60 bg-danger/10 text-danger'
                      : containsCurrent
                        ? 'border-primary bg-primary/10 text-fg'
                        : groupComplete
                          ? 'border-success/40 bg-success/10 text-fg'
                          : 'border-border bg-surface text-fg-secondary hover:bg-surface-elevated'
                }`}
              >
                <span>{group.label}</span>
                <span
                  className={
                    isExpanded ? 'text-white/85' : 'text-fg-muted'
                  }
                >
                  {groupAnsweredCount}/{groupQuestions.length}
                </span>
              </button>
            );
          })}
        </div>

        {expandedGroup && (
          <div
            className="grid grid-cols-5 gap-1.5 border-t border-border pt-3 sm:grid-cols-10"
            role="group"
            aria-label={`Questions ${expandedGroup.label}`}
          >
            {questions
              .slice(expandedGroup.start, expandedGroup.end)
              .map((q, offset) => {
                const idx = expandedGroup.start + offset;
                const isAnswered = answers[q.question_key] !== undefined;
                const isMissing = missingKeys.includes(q.question_key);
                const isActive = idx === currentIndex;
                const isNavigable = isAnswered || isActive;
                return (
                  <button
                    key={q.id}
                    type="button"
                    disabled={!isNavigable}
                    onClick={() => {
                      if (isNavigable) setCurrentIndex(idx);
                    }}
                    aria-label={`Go to question ${idx + 1}${isAnswered ? ' (answered)' : isActive ? ' (current, unanswered)' : ' (unanswered, unavailable)'}`}
                    aria-current={isActive ? 'true' : undefined}
                    className={`flex h-9 w-full items-center justify-center rounded-md border text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      isActive
                        ? 'border-primary bg-primary text-white'
                        : isAnswered
                          ? 'border-success/40 bg-success/10 text-fg hover:bg-success/20'
                          : isMissing
                            ? 'cursor-not-allowed border-danger/60 bg-danger/10 text-danger/80 opacity-60'
                            : 'cursor-not-allowed border-border/60 bg-surface-elevated/40 text-fg-muted/50 opacity-50'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
          </div>
        )}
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

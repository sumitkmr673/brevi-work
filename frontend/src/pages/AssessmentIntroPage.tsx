import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  getAssessmentStatus,
  retakeExtended,
  startAssessmentAttempt,
  upgradeToExtended,
} from '../lib/assessmentApi';
import {
  ASSESSMENT_OPTIONS,
  type AssessmentStatusResponse,
  type AssessmentVersion,
} from '../types/assessment';
import { AssessmentCard } from '../components/assessment/AssessmentCard';
import { ResponseScalePreview } from '../components/assessment/ResponseScalePreview';
import { PageHeader, Section } from '../components/layout';
import { Badge, Button, buttonVariants, Card } from '../components/ui';

const STATUS_DISPLAY: Record<
  AssessmentStatusResponse['status'],
  { label: string; variant: 'neutral' | 'secondary' | 'success' }
> = {
  not_started: { label: 'Not started', variant: 'neutral' },
  in_progress: { label: 'In progress', variant: 'secondary' },
  completed_standard: { label: 'Completed · Standard', variant: 'success' },
  completed_extended: { label: 'Completed · Extended', variant: 'success' },
};

const INTRO_POINTS = [
  'There are no right or wrong answers — respond according to your usual preferences.',
  'This assessment is not a clinical or diagnostic tool.',
  'Personality results are only one optional input; your work preferences and actual task information remain important.',
  'You can complete this later — all personality-independent features (such as My Tasks) remain available.',
];

export function AssessmentIntroPage() {
  const { session } = useAuth();
  const navigate = useNavigate();

  const [statusData, setStatusData] = useState<AssessmentStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedVersion, setSelectedVersion] = useState<AssessmentVersion>('standard');
  const [submitting, setSubmitting] = useState(false);

  const accessToken = session?.access_token;

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    setLoading(true);
    setError(null);

    getAssessmentStatus(accessToken)
      .then((data) => {
        if (!active) return;
        setStatusData(data);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load assessment status.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken]);

  const currentStatus = statusData?.status ?? 'not_started';
  const statusMeta = STATUS_DISPLAY[currentStatus];
  const selectedOption = ASSESSMENT_OPTIONS.find(
    (option) => option.id === selectedVersion
  )!;

  const progressPercent =
    statusData?.status === 'in_progress' && statusData.total_questions > 0
      ? Math.round((statusData.answered_count / statusData.total_questions) * 100)
      : 0;

  async function handleStart() {
    if (!accessToken || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const started = await startAssessmentAttempt(accessToken, selectedVersion);
      navigate(`/assessment/run/${started.attempt_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start assessment.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpgradeOrRetake(mode: 'upgrade' | 'retake') {
    if (!accessToken || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const started =
        mode === 'upgrade'
          ? await upgradeToExtended(accessToken)
          : await retakeExtended(accessToken);
      navigate(`/assessment/run/${started.attempt_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start assessment.');
    } finally {
      setSubmitting(false);
    }
  }

  const noActiveBank = !loading && statusData !== null && statusData.active_bank === null;

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader
        title="Understand how you prefer to work."
        description="BreviWork uses a personality assessment based on the four MBTI dichotomies as one optional input to understand your work preferences. The results can help inform personality-aware scheduling and insights."
        actions={
          <Badge variant={statusMeta.variant} className="shrink-0 whitespace-nowrap">
            {loading ? 'Loading...' : statusMeta.label}
          </Badge>
        }
      />

      {error && (
        <div
          role="alert"
          className="rounded-control border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          {error}
        </div>
      )}

      {noActiveBank && (
        <Card className="border-dashed bg-surface-elevated/30">
          <div className="space-y-1">
            <p className="text-sm font-medium text-fg">
              No active assessment bank published yet
            </p>
            <p className="text-caption">
              An administrator must publish an active question bank before new
              attempts can be started. Previously completed results (if any)
              remain accessible.
            </p>
          </div>
        </Card>
      )}

      {/* Status banner for in-progress and completed states */}
      {statusData?.status === 'in_progress' && statusData.in_progress_attempt && (
        <Card className="space-y-4 border-secondary/40 bg-secondary/5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h2 className="heading-section">Assessment in progress</h2>
              <p className="text-caption">
                {statusData.answered_count} of {statusData.total_questions} questions answered
              </p>
            </div>
            <Button
              onClick={() =>
                navigate(`/assessment/run/${statusData.in_progress_attempt!.id}`)
              }
            >
              Resume assessment
            </Button>
          </div>
          <div
            role="progressbar"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated"
          >
            <div
              className="h-full rounded-full bg-secondary transition-all"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </Card>
      )}

      {statusData?.status === 'completed_standard' && statusData.latest_completed_standard && (
        <Card className="flex flex-col gap-4 border-success/40 bg-success/5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2 className="heading-section">Standard Assessment completed</h2>
            <p className="text-caption">
              You may view your results or upgrade to Extended. Your completed
              Standard result remains preserved even if an upgrade is left
              incomplete.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() =>
                navigate(`/assessment/results/${statusData.latest_completed_standard!.id}`)
              }
            >
              View results
            </Button>
            <Button
              onClick={() => handleUpgradeOrRetake('upgrade')}
              disabled={submitting || noActiveBank}
            >
              Upgrade to Extended
            </Button>
          </div>
        </Card>
      )}

      {statusData?.status === 'completed_extended' && statusData.latest_completed_extended && (
        <Card className="flex flex-col gap-4 border-success/40 bg-success/5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2 className="heading-section">Extended Assessment completed</h2>
            <p className="text-caption">
              You may view your results or retake Extended at any time. Previous
              completed assessments remain preserved.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() =>
                navigate(`/assessment/results/${statusData.latest_completed_extended!.id}`)
              }
            >
              View results
            </Button>
            <Button
              variant="outline"
              onClick={() => handleUpgradeOrRetake('retake')}
              disabled={submitting || noActiveBank}
            >
              Retake Extended
            </Button>
          </div>
        </Card>
      )}

      {/* Key guidance */}
      <Card>
        <h2 className="heading-section mb-3">Before you begin</h2>
        <ul className="space-y-2.5 text-sm text-fg-secondary">
          {INTRO_POINTS.map((point) => (
            <li key={point} className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
              />
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </Card>

      {/* Assessment selection for initial users */}
      {currentStatus === 'not_started' && (
        <Section
          title="Choose an assessment"
          description="Select one version to get started. You do not need to complete both."
        >
          <div
            role="radiogroup"
            aria-label="Assessment version"
            className="grid gap-4 md:grid-cols-2"
          >
            {ASSESSMENT_OPTIONS.map((option) => (
              <AssessmentCard
                key={option.id}
                option={option}
                selected={selectedVersion === option.id}
                onSelect={(id) => setSelectedVersion(id)}
              />
            ))}
          </div>

          <p className="text-caption">
            Note: Both versions cover the four dichotomies and share the same 8
            work-preference questions. Extended uses a longer set of independently
            developed statements; neither version is presented as clinically or
            scientifically superior. If you start with Standard, you can upgrade
            to Extended later.
          </p>

          <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <Link
              to="/tasks"
              className={buttonVariants({
                variant: 'ghost',
                className: 'w-full sm:w-auto',
              })}
            >
              Skip for now — go to My Tasks
            </Link>

            <Button
              onClick={handleStart}
              disabled={submitting || loading || noActiveBank}
              className="w-full sm:w-auto"
            >
              {submitting
                ? 'Starting...'
                : `Start ${selectedOption.title}`}
            </Button>
          </div>
        </Section>
      )}

      {/* Five-point response scale */}
      <Section title="How responses work">
        <ResponseScalePreview />
      </Section>
    </div>
  );
}

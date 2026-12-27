import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  getAssessmentResults,
  retakeExtended,
  upgradeToExtended,
} from '../lib/assessmentApi';
import type { AssessmentResultResponse } from '../types/assessment';
import { PageHeader, Section } from '../components/layout';
import { Badge, Button, buttonVariants, Card } from '../components/ui';

const DICHOTOMY_NAMES: Record<'EI' | 'SN' | 'TF' | 'JP', string> = {
  EI: 'Extraversion (E) — Introversion (I)',
  SN: 'Sensing (S) — Intuition (N)',
  TF: 'Thinking (T) — Feeling (F)',
  JP: 'Judging (J) — Perceiving (P)',
};

const STRENGTH_BADGE: Record<'low' | 'neutral' | 'high', { label: string; variant: 'neutral' | 'secondary' | 'success' }> = {
  low: { label: 'Low preference', variant: 'neutral' },
  neutral: { label: 'Flexible / neutral', variant: 'secondary' },
  high: { label: 'Strong preference', variant: 'success' },
};

export function AssessmentResultsPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const { session } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AssessmentResultResponse | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const accessToken = session?.access_token;

  useEffect(() => {
    if (!accessToken || !attemptId) return;
    let active = true;
    setLoading(true);
    setError(null);

    getAssessmentResults(accessToken, attemptId)
      .then((data) => {
        if (!active) return;
        setResult(data);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load results.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, attemptId]);

  async function handleNextAction(mode: 'upgrade' | 'retake') {
    if (!accessToken || actionBusy) return;
    setActionBusy(true);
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
      setActionBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl py-12 text-center text-sm text-fg-muted">
        Loading results...
      </div>
    );
  }

  if (error || !result) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <PageHeader title="Results unavailable" />
        <Card className="space-y-4">
          <p className="text-sm text-fg-secondary">
            {error ?? 'No results were found for this assessment attempt.'}
          </p>
          <Link to="/assessment" className={buttonVariants({ variant: 'outline' })}>
            Back to Assessment
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader
        title="Assessment Results"
        description={`Provisional ${result.attempt.version === 'extended' ? 'Extended (80-item)' : 'Standard (40-item)'} summary completed ${result.attempt.completed_at ? new Date(result.attempt.completed_at).toLocaleDateString() : ''}.`}
        actions={<Badge variant="secondary">Provisional · Unvalidated</Badge>}
      />

      {/* Provisional pattern card */}
      <Card className="space-y-4 border-primary/40 bg-primary/5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wide text-fg-muted">
              Provisional preference pattern
            </p>
            <p className="text-3xl font-bold tracking-widest text-fg">
              {result.provisional_code}
            </p>
            {result.has_unresolved_dimensions && (
              <p className="text-xs text-fg-secondary">
                &ldquo;X&rdquo; marks a near-tie dimension (|D| ≤{' '}
                {result.near_tie_threshold}), which is intentionally left
                unresolved rather than forced into a label.
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {result.attempt.version === 'standard' ? (
              <Button
                onClick={() => handleNextAction('upgrade')}
                disabled={actionBusy}
              >
                Upgrade to Extended
              </Button>
            ) : (
              <Button
                variant="outline"
                onClick={() => handleNextAction('retake')}
                disabled={actionBusy}
              >
                Retake Extended
              </Button>
            )}
            <Link to="/assessment" className={buttonVariants({ variant: 'outline' })}>
              Back to Assessment
            </Link>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-fg-secondary">
          {result.disclaimer}
        </p>
      </Card>

      {/* Four dichotomies */}
      <Section
        title="Personality Dichotomy Leaning"
        description={`Axis scores run from −100 (${result.dichotomies.map((d) => d.second_pole).join('/')}) to +100 (${result.dichotomies.map((d) => d.first_pole).join('/')}). Near-tie band: ±${result.near_tie_threshold}.`}
      >
        <div className="grid gap-4">
          {result.dichotomies.map((d) => {
            // Map -100..+100 onto 0..100% slider track (0 = second pole, 100 = first pole)
            const markerPct = Math.max(0, Math.min(100, (d.normalized_score + 100) / 2));
            return (
              <Card key={d.domain} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-fg">
                      {DICHOTOMY_NAMES[d.domain]}
                    </h3>
                    <p className="text-xs text-fg-muted">
                      D = {d.normalized_score > 0 ? `+${d.normalized_score}` : d.normalized_score} · R = {d.raw_sum} across {d.item_count} items
                    </p>
                  </div>
                  {d.is_near_tie ? (
                    <Badge variant="neutral">Near tie / unresolved</Badge>
                  ) : (
                    <Badge variant="secondary">Leans {d.leaning}</Badge>
                  )}
                </div>

                <div className="relative h-3 w-full rounded-full bg-surface-elevated">
                  {/* Near-tie band centered around 50% */}
                  <div
                    aria-hidden="true"
                    className="absolute top-0 h-3 rounded-full bg-fg-muted/15"
                    style={{
                      left: `${50 - d.near_tie_threshold / 2}%`,
                      width: `${d.near_tie_threshold}%`,
                    }}
                  />
                  {/* Marker */}
                  <div
                    aria-hidden="true"
                    className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-primary shadow"
                    style={{ left: `${markerPct}%` }}
                  />
                </div>
                <div className="flex justify-between text-xs text-fg-muted">
                  <span>{d.second_pole} (−100)</span>
                  <span>Near tie (±{d.near_tie_threshold})</span>
                  <span>{d.first_pole} (+100)</span>
                </div>
              </Card>
            );
          })}
        </div>
      </Section>

      {/* Work preferences */}
      <Section
        title="Direct Work Preferences"
        description="Reported independently of personality scores. Direct work preferences always override personality-based scheduling assumptions."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {result.work_preferences.map((wp) => {
            const meta = STRENGTH_BADGE[wp.strength];
            return (
              <Card key={wp.question_key} className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium text-fg">{wp.label}</p>
                  <Badge variant={meta.variant} className="shrink-0">
                    {wp.value}/5
                  </Badge>
                </div>
                <p className="text-xs text-fg-muted">{meta.label}</p>
              </Card>
            );
          })}
        </div>
      </Section>
    </div>
  );
}

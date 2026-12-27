import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  getWorkPreferences,
  type WorkPreferenceAnalysisResponse,
  type WorkPreferenceBand,
} from '../lib/workPreferencesApi';
import { PageHeader, Section } from '../components/layout';
import { Badge, Button, buttonVariants, Card } from '../components/ui';

const BAND_BADGE: Record<
  WorkPreferenceBand,
  'success' | 'secondary' | 'neutral' | 'warning'
> = {
  higher: 'success',
  neutral: 'secondary',
  lower: 'neutral',
  missing: 'warning',
};

const SCALE_POINTS = [1, 2, 3, 4, 5] as const;

export function WorkPreferencesPage() {
  const { session } = useAuth();
  const [data, setData] = useState<WorkPreferenceAnalysisResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const accessToken = session?.access_token;

  const loadPreferences = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const result = await getWorkPreferences(accessToken);
      setData(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load work preference analysis.'
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    loadPreferences();
  }, [loadPreferences]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <PageHeader
          title="Work Preference Analysis"
          description="Your directly stated preferences from the latest completed assessment."
        />
        <Card className="py-12 text-center text-sm text-fg-muted">
          Loading work preference analysis...
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <PageHeader
          title="Work Preference Analysis"
          description="Your directly stated preferences from the latest completed assessment."
        />
        <Card className="space-y-4 border-danger/40 bg-danger/5">
          <div role="alert" className="text-sm text-danger">
            {error}
          </div>
          <Button variant="outline" onClick={loadPreferences}>
            Retry
          </Button>
        </Card>
      </div>
    );
  }

  if (!data || !data.available) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <PageHeader
          title="Work Preference Analysis"
          description="Directly stated work preferences take precedence over personality-based assumptions."
        />
        <Card className="space-y-4">
          <h2 className="heading-section">No completed assessment yet</h2>
          <p className="text-sm text-fg-secondary">
            Work Preference Analysis becomes available once you complete a
            Standard or Extended assessment. It summarizes your eight directly
            stated work-preference responses without inferring preferences from
            personality labels.
          </p>
          <div className="pt-1">
            <Link to="/assessment" className={buttonVariants()}>
              Go to Personality Assessment
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const completedLabel = data.completed_at
    ? new Date(data.completed_at).toLocaleDateString()
    : '';
  const typeLabel =
    data.assessment_type === 'extended' ? 'Extended' : 'Standard';

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader
        title="Work Preference Analysis"
        description={`Reflects your directly stated responses from the ${typeLabel} assessment${completedLabel ? ` completed ${completedLabel}` : ''}.`}
        actions={
          <Badge variant="secondary" className="shrink-0 whitespace-nowrap">
            Direct preferences
          </Badge>
        }
      />

      {!data.is_complete && (
        <Card className="border-warning/40 bg-warning/10">
          <p className="text-sm text-fg">
            {data.missing_question_keys.length} of {data.expected_count}{' '}
            work-preference responses are missing. Unanswered items are shown as
            &ldquo;Not answered&rdquo; and are never treated as neutral.
          </p>
        </Card>
      )}

      {/* Concise factual summary */}
      {data.summary && (
        <Card className="space-y-4 border-primary/30 bg-primary/5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="heading-section">Overview</h2>
            <div className="flex flex-wrap gap-2">
              <Badge variant="success" className="whitespace-nowrap">
                {data.summary.higher_count} higher (4–5)
              </Badge>
              <Badge variant="secondary" className="whitespace-nowrap">
                {data.summary.neutral_count} neutral (3)
              </Badge>
              <Badge variant="neutral" className="whitespace-nowrap">
                {data.summary.lower_count} lower (1–2)
              </Badge>
              {data.summary.missing_count > 0 && (
                <Badge variant="warning" className="whitespace-nowrap">
                  {data.summary.missing_count} missing
                </Badge>
              )}
            </div>
          </div>

          <p className="text-sm leading-relaxed text-fg-secondary">
            {data.summary.overview}
          </p>

          <p className="text-xs leading-relaxed text-fg-muted">
            {data.disclaimer}
          </p>

          {data.assessment_attempt_id && (
            <div className="flex flex-wrap gap-2 pt-1">
              <Link
                to={`/assessment/results/${data.assessment_attempt_id}`}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                View assessment results
              </Link>
              <Link
                to="/assessment"
                className={buttonVariants({ variant: 'ghost', size: 'sm' })}
              >
                Manage assessment
              </Link>
            </div>
          )}
        </Card>
      )}

      {/* Individual preference cards */}
      <Section
        title="Eight Stated Work Preferences"
        description="Original 1–5 responses preserved as inputs for future personality-aware scheduling. Direct preferences always take precedence over personality-based assumptions."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {data.preferences.map((pref) => {
            const badgeVariant = BAND_BADGE[pref.preference_band];
            return (
              <Card key={pref.question_key} className="flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-fg">
                        {pref.category}
                      </p>
                      <p className="text-xs text-fg-muted">
                        {pref.question_key}
                      </p>
                    </div>
                    <Badge
                      variant={badgeVariant}
                      className="shrink-0 whitespace-nowrap"
                    >
                      {pref.response !== null ? `${pref.response} / 5` : '—'}
                    </Badge>
                  </div>

                  <p className="text-sm leading-relaxed text-fg-secondary">
                    {pref.question}
                  </p>
                </div>

                <div className="space-y-2">
                  <div
                    className="grid grid-cols-5 gap-1.5"
                    role="img"
                    aria-label={
                      pref.response !== null
                        ? `Selected ${pref.response} out of 5: ${pref.interpretation}`
                        : 'Not answered'
                    }
                  >
                    {SCALE_POINTS.map((point) => {
                      const active =
                        pref.response !== null && point <= pref.response;
                      const selected = pref.response === point;
                      return (
                        <div
                          key={point}
                          className={`flex h-7 items-center justify-center rounded-md border text-xs font-medium transition-colors ${
                            selected
                              ? 'border-primary bg-primary text-white'
                              : active
                                ? 'border-primary/40 bg-primary/15 text-fg'
                                : 'border-border bg-surface-elevated/40 text-fg-muted'
                          }`}
                        >
                          {point}
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-xs font-medium text-fg-secondary">
                    {pref.interpretation}
                  </p>
                </div>
              </Card>
            );
          })}
        </div>
      </Section>
    </div>
  );
}

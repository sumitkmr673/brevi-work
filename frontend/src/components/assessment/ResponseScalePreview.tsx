import { RESPONSE_SCALE } from '../../types/assessment';
import { Badge, Card } from '../ui';

export function ResponseScalePreview() {
  return (
    <Card className="space-y-5">
      <div className="space-y-1">
        <p className="text-secondary">
          For each statement, choose the response that best reflects your usual
          preferences.
        </p>
      </div>

      <ol className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {RESPONSE_SCALE.map((point) => (
          <li
            key={point.value}
            className="flex items-center gap-2.5 rounded-control border border-border bg-surface-elevated/60 px-3 py-2.5 lg:flex-col lg:items-center lg:gap-1.5 lg:text-center"
          >
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
              {point.value}
            </span>
            <span className="text-xs font-medium text-fg-secondary">
              {point.label}
            </span>
          </li>
        ))}
      </ol>

      <div className="rounded-control border border-dashed border-border bg-surface-elevated/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="neutral">Example statement</Badge>
          <span className="text-caption">
            Illustrative only — not an actual assessment question
          </span>
        </div>
        <p className="mt-2.5 text-sm font-medium text-fg">
          &ldquo;I prefer having a clear outline before starting an unfamiliar
          task.&rdquo;
        </p>
      </div>
    </Card>
  );
}

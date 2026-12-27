import type { AssessmentOption } from '../../types/assessment';
import { Badge, Card, cn } from '../ui';

interface AssessmentCardProps {
  option: AssessmentOption;
  selected: boolean;
  onSelect: (id: AssessmentOption['id']) => void;
  disabled?: boolean;
}

export function AssessmentCard({
  option,
  selected,
  onSelect,
  disabled = false,
}: AssessmentCardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={() => onSelect(option.id)}
      className={cn(
        'w-full rounded-card text-left transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg',
        'disabled:cursor-not-allowed disabled:opacity-60'
      )}
    >
      <Card
        className={cn(
          'flex h-full flex-col justify-between transition-colors',
          selected
            ? 'border-primary bg-primary/5'
            : 'border-border hover:border-border-strong'
        )}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="heading-section">{option.title}</h3>
                {selected && <Badge variant="primary">Selected</Badge>}
              </div>
              <p className="text-caption">{option.estimatedMinutes}</p>
            </div>

            <span
              aria-hidden="true"
              className={cn(
                'mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
                selected ? 'border-primary bg-primary' : 'border-border-strong'
              )}
            >
              {selected && (
                <span className="h-2 w-2 rounded-full bg-primary-fg" />
              )}
            </span>
          </div>

          <p className="text-secondary">{option.summary}</p>

          <ul className="space-y-2 border-t border-border pt-4 text-sm text-fg-secondary">
            {option.highlights.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <svg
                  className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m5 12 5 5L20 7" />
                </svg>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </Card>
    </button>
  );
}

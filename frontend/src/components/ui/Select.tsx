import { forwardRef, useId, type SelectHTMLAttributes } from 'react';
import { cn } from './cn';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, label, hint, error, id, children, ...props }, ref) => {
    const generatedId = useId();
    const selectId = id ?? generatedId;
    const messageId = error || hint ? `${selectId}-message` : undefined;

    return (
      <div className="w-full min-w-0 space-y-1.5">
        {label && (
          <label htmlFor={selectId} className="block text-label">
            {label}
          </label>
        )}
        <select
          ref={ref}
          id={selectId}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={messageId}
          className={cn(
            'block h-11 w-full min-w-0 rounded-control border bg-surface px-3 text-sm text-fg transition-colors sm:h-9',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
            'disabled:cursor-not-allowed disabled:opacity-50',
            error
              ? 'border-danger focus-visible:border-danger focus-visible:ring-danger/40'
              : 'border-border hover:border-border-strong focus-visible:border-primary',
            className
          )}
          {...props}
        >
          {children}
        </select>
        {error ? (
          <p id={messageId} className="text-xs text-danger">
            {error}
          </p>
        ) : hint ? (
          <p id={messageId} className="text-caption">
            {hint}
          </p>
        ) : null}
      </div>
    );
  }
);

Select.displayName = 'Select';

import { forwardRef, useId, type TextareaHTMLAttributes } from 'react';
import { cn } from './cn';

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, hint, error, id, rows = 3, ...props }, ref) => {
    const generatedId = useId();
    const textareaId = id ?? generatedId;
    const messageId = error || hint ? `${textareaId}-message` : undefined;

    return (
      <div className="w-full min-w-0 space-y-1.5">
        {label && (
          <label htmlFor={textareaId} className="block text-label">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          rows={rows}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={messageId}
          className={cn(
            'block w-full rounded-control border bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-muted transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
            'disabled:cursor-not-allowed disabled:opacity-50',
            error
              ? 'border-danger focus-visible:border-danger focus-visible:ring-danger/40'
              : 'border-border hover:border-border-strong focus-visible:border-primary',
            className
          )}
          {...props}
        />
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

Textarea.displayName = 'Textarea';

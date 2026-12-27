import type { ReactNode } from 'react';
import { cn } from '../ui/cn';

export interface TopbarProps {
  children: ReactNode;
  className?: string;
}

export function Topbar({ children, className }: TopbarProps) {
  return (
    <header
      className={cn(
        'sticky top-0 z-30 flex h-14 w-full items-center justify-between gap-2 border-b border-border bg-surface/95 px-3 sm:gap-4 sm:px-6 lg:px-8',
        className
      )}
    >
      {children}
    </header>
  );
}

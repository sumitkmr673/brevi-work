import type { ReactNode } from 'react';
import { cn } from '../ui/cn';

export interface SidebarProps {
  children: ReactNode;
  className?: string;
}

export function Sidebar({ children, className }: SidebarProps) {
  return (
    <aside
      className={cn(
        'hidden w-72 shrink-0 flex-col border-r border-border bg-surface px-4 py-6 lg:flex',
        className
      )}
    >
      {children}
    </aside>
  );
}

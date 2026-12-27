import type { ReactNode } from 'react';
import { cn } from '../ui/cn';

export type ContainerWidth = 'sm' | 'md' | 'lg' | 'full';

export interface AppShellProps {
  children: ReactNode;
  sidebar?: ReactNode;
  topbar?: ReactNode;
  width?: ContainerWidth;
  className?: string;
}

const WIDTH_CLASSES: Record<ContainerWidth, string> = {
  sm: 'max-w-3xl',
  md: 'max-w-5xl',
  lg: 'max-w-7xl',
  full: 'max-w-none',
};

export function AppShell({
  children,
  sidebar,
  topbar,
  width = 'lg',
  className,
}: AppShellProps) {
  return (
    <div className="flex min-h-screen overflow-x-clip bg-bg text-fg">
      {sidebar}
      <div className="flex min-w-0 flex-1 flex-col">
        {topbar}
        <main
          className={cn(
            'mx-auto w-full flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8',
            WIDTH_CLASSES[width],
            className
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}

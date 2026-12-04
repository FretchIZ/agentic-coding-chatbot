import * as React from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface BubbleProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'muted' | 'warning' | 'destructive';
}

export const Bubble = React.forwardRef<HTMLDivElement, BubbleProps>(
  ({ className, variant = 'default', ...props }, ref) => {
    const variantClasses: Record<NonNullable<BubbleProps['variant']>, string> = {
      default:
        'bg-[var(--sb-bg-hover)] text-[var(--sb-text-primary)] border border-[var(--sb-border)]',
      muted:
        'bg-[var(--sb-bg-primary)]/85 text-[var(--sb-text-primary)] border border-[var(--sb-border)]',
      warning:
        'bg-amber-500/10 text-[var(--sb-text-primary)] border border-amber-500/40',
      destructive:
        'bg-red-500/10 text-[var(--sb-text-primary)] border border-red-500/40',
    };

    return (
      <div
        ref={ref}
        className={cn(
          'rounded-2xl shadow-sm transition-colors',
          variantClasses[variant],
          className,
        )}
        {...props}
      />
    );
  },
);
Bubble.displayName = 'Bubble';

export const BubbleContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('px-4 py-3 text-sm leading-relaxed', className)}
    {...props}
  />
));
BubbleContent.displayName = 'BubbleContent';

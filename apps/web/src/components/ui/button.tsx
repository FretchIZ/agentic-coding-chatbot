import * as React from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'ghost' | 'outline' | 'destructive';
  size?: 'default' | 'sm' | 'icon' | 'icon-xs';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', type = 'button', ...props }, ref) => {
    const variantClasses: Record<NonNullable<ButtonProps['variant']>, string> = {
      default:
        'bg-[var(--sb-accent)] text-[var(--sb-accent-foreground)] hover:opacity-90 shadow-sm',
      ghost:
        'text-[var(--sb-text-secondary)] hover:bg-[var(--sb-bg-hover)] hover:text-[var(--sb-text-primary)]',
      outline:
        'border border-[var(--sb-border)] bg-[var(--sb-bg-primary)] text-[var(--sb-text-primary)] hover:bg-[var(--sb-bg-hover)]',
      destructive:
        'bg-destructive text-destructive-foreground hover:opacity-90',
    };

    const sizeClasses: Record<NonNullable<ButtonProps['size']>, string> = {
      default: 'h-9 px-4 py-2 text-sm [&_svg]:size-4',
      sm: 'h-8 px-3 text-xs [&_svg]:size-3.5',
      icon: 'h-8 w-8 p-0 [&_svg]:size-4',
      'icon-xs': 'h-6 w-6 p-0 rounded-md [&_svg]:size-3.5',
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sb-accent)] disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0',
          variantClasses[variant],
          sizeClasses[size],
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

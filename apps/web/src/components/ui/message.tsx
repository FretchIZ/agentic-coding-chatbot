import * as React from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface MessageProps extends React.HTMLAttributes<HTMLDivElement> {
  align?: 'start' | 'end';
}

export const Message = React.forwardRef<HTMLDivElement, MessageProps>(
  ({ className, align = 'start', ...props }, ref) => (
    <div
      ref={ref}
      data-align={align}
      className={cn(
        'group/message flex w-full',
        align === 'end' ? 'justify-end' : 'justify-start',
        className,
      )}
      {...props}
    />
  ),
);
Message.displayName = 'Message';

export const MessageContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      'flex max-w-full flex-col gap-1.5 group-data-[align=end]/message:items-end group-data-[align=start]/message:items-start',
      className,
    )}
    {...props}
  />
));
MessageContent.displayName = 'MessageContent';

export const MessageFooter = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      'flex items-center gap-0.5 px-1 text-xs text-[var(--sb-text-secondary)]',
      className,
    )}
    {...props}
  />
));
MessageFooter.displayName = 'MessageFooter';

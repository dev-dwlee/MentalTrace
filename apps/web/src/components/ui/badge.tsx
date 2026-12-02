import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'border-[var(--primary-line)] bg-[var(--primary-soft)] text-[var(--primary)]',
        neutral: 'border-[var(--line)] bg-[var(--panel3)] text-[var(--primary)]',
        amber: 'border-[var(--amber-line)] bg-[var(--amber-soft)] text-[var(--amber)]',
        sky: 'border-[var(--sky-line)] bg-[var(--sky-soft)] text-[var(--sky)]',
        rose: 'border-[var(--rose-line)] bg-[var(--rose-soft)] text-[var(--rose)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

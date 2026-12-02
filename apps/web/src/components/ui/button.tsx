import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] text-xs font-bold transition-[background-color,border-color,filter,transform] duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-45 cursor-pointer',
  {
    variants: {
      variant: {
        default: 'bg-[var(--primary)] text-[var(--on-primary)] font-extrabold hover:brightness-105',
        outline:
          'border border-[var(--line)] bg-[var(--panel)] text-[var(--slate)] hover:border-[var(--line-hover)] hover:bg-[var(--panel2)] hover:text-[var(--ink)]',
        ghost:
          'bg-transparent text-[var(--muted)] hover:bg-[var(--panel2)] hover:text-[var(--ink)]',
        destructive:
          'border border-[var(--rose-line)] bg-[var(--rose-soft)] text-[var(--rose)] hover:bg-[var(--rose)] hover:text-[#101217]',
      },
      size: {
        default: 'px-3.5 py-2',
        sm: 'px-2.5 py-1.5 text-[11px]',
        lg: 'px-4 py-2.5 text-[13px]',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  )
);
Button.displayName = 'Button';

import * as React from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import { cn } from '@/lib/utils';

export const Switch = React.forwardRef<
  React.ComponentRef<typeof SwitchPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitive.Root
    ref={ref}
    className={cn(
      'peer inline-flex h-[22px] w-[40px] shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-[#30363d] transition-colors data-[state=checked]:bg-[var(--primary)]',
      className
    )}
    {...props}
  >
    <SwitchPrimitive.Thumb
      className={cn(
        'pointer-events-none block h-4 w-4 rounded-full bg-[#f2f6f5] transition-transform data-[state=checked]:translate-x-[19px] data-[state=unchecked]:translate-x-[3px] data-[state=checked]:bg-[var(--on-primary)]'
      )}
    />
  </SwitchPrimitive.Root>
));
Switch.displayName = 'Switch';

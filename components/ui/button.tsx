import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
  {
    variants: {
      variant: {
        primary: 'bg-forest text-white shadow-card hover:bg-forestDark',
        secondary: 'border border-line bg-card text-ink hover:border-forest/30 hover:bg-accent/35',
        ghost: 'text-ink hover:bg-accent/40',
        danger: 'bg-terracotta text-white hover:bg-[#a44e3d]',
        amber: 'bg-amber text-ink hover:bg-[#dfaa62]',
      },
      size: {
        default: 'px-4 py-2',
        sm: 'min-h-9 px-3 py-1.5 text-xs',
        lg: 'min-h-12 px-5 py-2.5 text-base',
        icon: 'h-11 w-11 p-0',
      },
    },
    defaultVariants: { variant: 'primary', size: 'default' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export { buttonVariants };

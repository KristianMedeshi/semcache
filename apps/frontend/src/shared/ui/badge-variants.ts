import { cva } from 'class-variance-authority';

export const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground',
        secondary: 'border-transparent bg-secondary text-secondary-foreground',
        teal: 'border-accent/70 bg-accent text-accent-foreground',
        outline: 'border-border bg-background text-foreground',
        success: 'border-success/30 bg-success-muted text-success',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold leading-5",
  {
    variants: {
      variant: {
        default: "bg-primary text-on-accent",
        secondary: "bg-ink/5 text-ink-soft",
        destructive:
          "bg-danger-soft text-danger ring-1 ring-inset ring-danger/20",
        outline: "border border-line text-ink-soft",
        success:
          "bg-success-soft text-success ring-1 ring-inset ring-success/20",
        warning:
          "bg-warning-soft text-warning ring-1 ring-inset ring-warning/20",
        info: "bg-primary-soft text-primary ring-1 ring-inset ring-primary/30",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant, ...props }, ref) => {
    return (
      <span
        ref={ref}
        className={cn(badgeVariants({ variant }), className)}
        {...props}
      />
    );
  },
);
Badge.displayName = "Badge";

export { Badge, badgeVariants };

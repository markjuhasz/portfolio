"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@web/lib/utils";

const alertVariants = cva(
  "group relative w-full rounded-lg border px-4 py-3 text-sm grid gap-x-3 gap-y-1 has-[>svg]:grid-cols-[auto_minmax(0,1fr)] has-[>svg]:[&>svg]:row-span-2 has-[>svg]:[&>svg]:col-start-1 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:translate-y-0.5",
  {
    variants: {
      variant: {
        default:
          "border-border/55 bg-muted/25 text-foreground dark:bg-muted/20 [&>svg]:text-muted-foreground",
        destructive:
          "border-destructive/35 bg-destructive/8 text-destructive dark:text-destructive [&>svg]:text-destructive"
      }
    },
    defaultVariants: {
      variant: "default"
    }
  }
);

const Alert = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>
>(({ className, variant, ...props }, ref) => (
  <div
    ref={ref}
    role="alert"
    className={cn(alertVariants({ variant }), className)}
    {...props}
  />
));
Alert.displayName = "Alert";

const AlertTitle = React.forwardRef<
  HTMLHeadingElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h5
    ref={ref}
    className={cn(
      "font-medium leading-snug tracking-tight group-has-[>svg]:col-start-2 group-has-[>svg]:row-start-1",
      className
    )}
    {...props}
  />
));
AlertTitle.displayName = "AlertTitle";

const AlertDescription = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      "text-sm text-muted-foreground [&_p]:leading-relaxed group-has-[>svg]:col-start-2 group-has-[>svg]:row-start-2",
      className
    )}
    {...props}
  />
));
AlertDescription.displayName = "AlertDescription";

export { Alert, AlertTitle, AlertDescription };

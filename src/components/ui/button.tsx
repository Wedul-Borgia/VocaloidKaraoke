import type { ComponentProps } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "uiButton tw:shrink-0 tw:whitespace-nowrap tw:disabled:pointer-events-none",
  {
    variants: {
      variant: {
        primary: "primary",
        secondary: "tw:text-foreground",
        ghost: "tw:text-muted-foreground",
        destructive: "tw:text-destructive",
      },
      size: { default: "", lg: "big", icon: "tw:aspect-square" },
    },
    defaultVariants: { variant: "secondary", size: "default" },
  },
);
export function Button({
  className,
  asChild = false,
  variant = "secondary",
  size = "default",
  type,
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Root = asChild ? Slot : "button";
  return (
    <Root
      type={asChild ? undefined : (type ?? "button")}
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

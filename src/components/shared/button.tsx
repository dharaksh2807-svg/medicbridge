"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "./utils";

export const sharedButtonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-[#0F766E] text-white shadow-[0_1px_2px_rgba(15,23,42,0.08)] hover:bg-[#115E59] active:bg-[#134E4A]",
        primary:
          "bg-[#0F766E] text-white shadow-[0_1px_2px_rgba(15,23,42,0.08)] hover:bg-[#115E59] active:bg-[#134E4A]",
        navy: "bg-[#0F172A] text-white shadow-[0_1px_2px_rgba(15,23,42,0.08)] hover:bg-[#1E293B]",
        destructive:
          "bg-[#991B1B] text-white shadow-[0_1px_2px_rgba(15,23,42,0.08)] hover:bg-[#7F1D1D] focus-visible:ring-[#991B1B]",
        outline:
          "border border-[#CBD5E1] bg-white text-[#0F172A] shadow-[0_1px_1px_rgba(15,23,42,0.03)] hover:bg-[#F8FAFC] hover:border-[#94A3B8]",
        secondary:
          "border border-[#E2E8F0] bg-[#F1F5F9] text-[#0F172A] hover:bg-[#E2E8F0]",
        ghost:
          "text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0F172A]",
        link: "text-[#0F766E] underline-offset-4 hover:underline",
      },
      size: {
        xs: "h-7 gap-1 rounded px-2 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-8 gap-1.5 rounded-md px-3 text-xs",
        default: "h-9 px-4 py-2 text-sm",
        lg: "h-10 rounded-md px-5 text-sm",
        icon: "size-9",
        "icon-sm": "size-8",
        "icon-xs": "size-7 rounded [&_svg:not([class*='size-'])]:size-3.5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof sharedButtonVariants> {
  asChild?: boolean;
  loading?: boolean;
  loadingText?: string;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      loadingText,
      disabled,
      children,
      type = "button",
      ...props
    },
    ref,
  ) => {
    if (asChild) {
      return (
        <Slot
          ref={ref}
          data-slot="button"
          className={cn(sharedButtonVariants({ variant, size, className }))}
          {...props}
        >
          {children}
        </Slot>
      );
    }

    return (
      <button
        ref={ref}
        type={type}
        data-slot="button"
        aria-busy={loading || undefined}
        disabled={disabled || loading}
        className={cn(sharedButtonVariants({ variant, size, className }))}
        {...props}
      >
        {loading ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            <span>{loadingText ?? children}</span>
          </>
        ) : (
          children
        )}
      </button>
    );
  },
);

Button.displayName = "Button";

export { sharedButtonVariants as buttonVariants };

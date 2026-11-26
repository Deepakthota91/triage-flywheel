import * as React from "react";
import { AlertCircle, CheckCircle2, Clock, Info } from "lucide-react";

export type BadgeTone = "neutral" | "accent" | "success" | "warn" | "danger";

const toneStyles: Record<BadgeTone, string> = {
  neutral: "bg-[var(--surface)] text-[var(--ink)] border-[var(--rule)]",
  accent: "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--rule)]",
  success: "bg-[var(--success-bg)] text-[var(--success)] border-[var(--rule)]",
  warn: "bg-[var(--warn-bg)] text-[var(--warn)] border-[var(--rule)]",
  danger: "bg-[var(--danger-bg)] text-[var(--danger)] border-[var(--rule)]",
};

const toneIcons: Record<BadgeTone, React.ReactNode> = {
  neutral: null,
  accent: <Info className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />,
  success: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />,
  warn: <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />,
  danger: <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />,
};

export interface BadgeProps {
  tone?: BadgeTone;
  children: React.ReactNode;
  showIcon?: boolean;
  className?: string;
}

export function Badge({
  tone = "neutral",
  children,
  showIcon = true,
  className = "",
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[var(--radius-control)] border px-2 py-0.5 text-[12px] font-medium whitespace-nowrap ${toneStyles[tone]} ${className}`}
    >
      {showIcon ? toneIcons[tone] : null}
      <span>{children}</span>
    </span>
  );
}

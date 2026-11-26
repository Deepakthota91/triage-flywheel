import * as React from "react";

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--bg)] p-6">
      <div className="space-y-1">
        <h3 className="text-[16px] font-semibold text-[var(--ink)]">{title}</h3>
        <p className="max-w-[60ch] text-[14px] text-[var(--text-muted)]">
          {description}
        </p>
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  );
}

"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogContent({
  title,
  description,
  children,
  className = "",
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40" />
      <DialogPrimitive.Content
        className={`fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[var(--radius-control)] border border-[var(--rule)] bg-[var(--bg)] p-6 shadow-[var(--shadow-popover)] focus:outline-none ${className}`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--rule)] pb-3">
          <div className="space-y-1">
            <DialogPrimitive.Title className="text-[18px] font-semibold text-[var(--ink)]">
              {title}
            </DialogPrimitive.Title>
            {description ? (
              <DialogPrimitive.Description className="text-[14px] text-[var(--text-muted)]">
                {description}
              </DialogPrimitive.Description>
            ) : null}
          </div>
          <DialogPrimitive.Close
            aria-label="Close dialog"
            className="rounded-[var(--radius-control)] p-1 text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </DialogPrimitive.Close>
        </div>
        <div className="pt-4">{children}</div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

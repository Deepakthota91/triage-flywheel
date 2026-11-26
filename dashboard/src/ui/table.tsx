import * as React from "react";

export function TableContainer({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`w-full overflow-x-auto rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--bg)] ${className}`}
    >
      {children}
    </div>
  );
}

export function Table({
  children,
  className = "",
  ...props
}: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <table
      className={`w-full border-collapse text-left text-[14px] ${className}`}
      {...props}
    >
      {children}
    </table>
  );
}

export function TableHead({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <thead
      className={`border-b border-[var(--rule)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--text-muted)] ${className}`}
    >
      {children}
    </thead>
  );
}

export function TableBody({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <tbody className={`divide-y divide-[var(--rule)] ${className}`}>{children}</tbody>;
}

export function TableRow({
  children,
  className = "",
  ...props
}: React.HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr className={`hover:bg-[var(--surface)]/60 ${className}`} {...props}>
      {children}
    </tr>
  );
}

export function TableHeaderCell({
  children,
  className = "",
  ...props
}: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={`px-3.5 py-2.5 font-semibold whitespace-nowrap ${className}`}
      {...props}
    >
      {children}
    </th>
  );
}

export function TableCell({
  children,
  className = "",
  ...props
}: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={`px-3.5 py-2.5 align-top text-[var(--ink)] ${className}`} {...props}>
      {children}
    </td>
  );
}

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const numberFormatter = new Intl.NumberFormat("en-US");
const percentFormatter = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 1,
});

export function formatDate(iso: string | Date): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return "Invalid date";
  return dateFormatter.format(date);
}

export function formatDateTime(iso: string | Date): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return "Invalid date";
  return dateTimeFormatter.format(date);
}

export function formatNumber(n: number): string {
  return numberFormatter.format(n);
}

export function formatPercent(ratio: number): string {
  return percentFormatter.format(ratio);
}

export function formatDurationSeconds(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = (seconds / 3600).toFixed(1);
  return `${hours}h`;
}

export function formatCountdown(targetIso: string, nowMs: number = Date.now()): string {
  const diffMs = new Date(targetIso).getTime() - nowMs;
  const absMinutes = Math.round(Math.abs(diffMs) / 60000);
  if (diffMs < 0) {
    if (absMinutes < 60) return `${absMinutes}m overdue`;
    return `${Math.floor(absMinutes / 60)}h ${absMinutes % 60}m overdue`;
  }
  if (absMinutes < 60) return `${absMinutes}m left`;
  return `${Math.floor(absMinutes / 60)}h ${absMinutes % 60}m left`;
}

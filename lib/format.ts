const dateTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/New_York",
});
const dateOnly = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  return dateTime.format(typeof value === "string" ? new Date(value) : value);
}

/** For `date` columns (YYYY-MM-DD) — formatted in UTC so the day never shifts. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  return dateOnly.format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}

export function formatMoney(cents: number | null | undefined, currency = "USD"): string {
  if (cents == null) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}

export function formatPercent(value: number | null | undefined, digits = 0): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

export const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  association_admin: "Association Admin",
  org_admin: "Point Person",
  report_viewer: "Report Viewer",
};

/**
 * Survey windows are chosen as calendar dates. PROVISIONAL: they are
 * interpreted in US Eastern time — the survey opens at 9:00 AM on the start
 * date and closes at 11:59 PM on the end date. (Per-organization time zones
 * can come later.)
 */
export const SURVEY_TIME_ZONE = "America/New_York";

/** UTC instant for a wall-clock time in a time zone (DST-aware). */
export function zonedTimeToUtc(date: string, hour: number, minute: number, timeZone = SURVEY_TIME_ZONE): Date {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, hour, minute);
  const offset = (instant: number) => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
        .formatToParts(new Date(instant))
        .map((p) => [p.type, p.value]),
    );
    const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
    return asUtc - instant;
  };
  let t = guess - offset(guess);
  t = guess - offset(t);
  return new Date(t);
}

export const surveyOpensAt = (date: string) => zonedTimeToUtc(date, 9, 0);
export const surveyClosesAt = (date: string) => zonedTimeToUtc(date, 23, 59);

/** yyyy-mm-dd of an instant in the survey time zone (for date inputs). */
export function toZonedDateInput(value: string | Date | null | undefined, timeZone = SURVEY_TIME_ZONE): string {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}

export function formatSurveyDate(value: string | Date | null | undefined, withTime = false): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: SURVEY_TIME_ZONE,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit", timeZoneName: "short" } : {}),
  }).format(new Date(value));
}

/** Default date-picker values for a new survey window (computed at request time). */
export function defaultWindowInputs(now = new Date()) {
  const day = 86_400_000;
  return {
    minDate: toZonedDateInput(new Date(now.getTime() + day)),
    start: toZonedDateInput(new Date(now.getTime() + 8 * day)),
    end: toZonedDateInput(new Date(now.getTime() + 22 * day)),
    now: now.getTime(),
  };
}

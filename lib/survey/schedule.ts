const DAY = 86_400_000;

/**
 * Reminder instants for an assessment: N days after launch, plus M days before
 * close; only those strictly inside the window, de-duplicated (within 12h) and sorted.
 */
export function reminderSchedule(launchedAt: Date, closesAt: Date, daysAfterLaunch: number[], daysBeforeClose: number): Date[] {
  const instants = [
    ...daysAfterLaunch.map((d) => launchedAt.getTime() + d * DAY),
    ...(daysBeforeClose > 0 ? [closesAt.getTime() - daysBeforeClose * DAY] : []),
  ]
    .filter((t) => t > launchedAt.getTime() && t < closesAt.getTime())
    .sort((a, b) => a - b);
  const out: number[] = [];
  for (const t of instants) if (!out.length || t - out[out.length - 1] > DAY / 2) out.push(t);
  return out.map((t) => new Date(t));
}

/** How many reminders should have gone out by `now`. */
export function remindersDue(schedule: Date[], now: Date): number {
  return schedule.filter((d) => d.getTime() <= now.getTime()).length;
}

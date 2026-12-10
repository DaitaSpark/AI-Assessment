/**
 * Auto-approval rules for survey launches (§3C.14).
 *
 * PROVISIONAL(§12.10): the engine is built but OFF — every launch goes to the
 * Super Admin review queue. The result is still computed and shown to the
 * reviewer. Flip AUTO_APPROVAL_ENABLED (and confirm the rule values) to turn
 * it on.
 */
export const AUTO_APPROVAL_ENABLED = false;

export type LaunchRules = {
  minParticipants: number;
  minFieldShare: number;
  /** start date must be at least this many days out */
  minLeadDays: number;
  minWindowDays: number;
  maxWindowDays: number;
};

export const DEFAULT_LAUNCH_RULES: LaunchRules = {
  minParticipants: 10,
  minFieldShare: 0.3,
  minLeadDays: 3,
  minWindowDays: 7,
  maxWindowDays: 45,
};

export type LaunchInput = {
  participants: number;
  fieldShare: number;
  start: Date;
  end: Date;
  now?: Date;
};

export type RuleCheck = { rule: string; label: string; passed: boolean; detail: string };
export type RuleResult = { passed: boolean; autoApprove: boolean; checks: RuleCheck[]; evaluatedAt: string };

const DAY = 86_400_000;

export function evaluateLaunchRules(input: LaunchInput, rules: LaunchRules = DEFAULT_LAUNCH_RULES): RuleResult {
  const now = input.now ?? new Date();
  const leadDays = (input.start.getTime() - now.getTime()) / DAY;
  const windowDays = (input.end.getTime() - input.start.getTime()) / DAY;
  const pct = (n: number) => `${Math.round(n * 100)}%`;

  const checks: RuleCheck[] = [
    {
      rule: "min_participants",
      label: `At least ${rules.minParticipants} participants`,
      passed: input.participants >= rules.minParticipants,
      detail: `${input.participants} on the roster`,
    },
    {
      rule: "min_field_share",
      label: `At least ${pct(rules.minFieldShare)} field participants`,
      passed: input.fieldShare >= rules.minFieldShare,
      detail: `${pct(input.fieldShare)} field`,
    },
    {
      rule: "min_lead_days",
      label: `Starts at least ${rules.minLeadDays} days from now`,
      passed: leadDays >= rules.minLeadDays,
      detail: `${Math.max(0, Math.floor(leadDays))} days out`,
    },
    {
      rule: "window_length",
      label: `Open ${rules.minWindowDays}–${rules.maxWindowDays} days`,
      passed: windowDays >= rules.minWindowDays && windowDays <= rules.maxWindowDays,
      detail: `${Math.round(windowDays)} days`,
    },
  ];
  const passed = checks.every((c) => c.passed);
  return { passed, autoApprove: AUTO_APPROVAL_ENABLED && passed, checks, evaluatedAt: now.toISOString() };
}

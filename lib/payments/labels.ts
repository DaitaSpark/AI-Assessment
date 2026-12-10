export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  not_required: "Not required",
  awaiting_approval: "Awaiting approval",
  invoice_sent: "Invoice sent",
  paid: "Paid",
  waived: "Waived",
};

export const ORG_STATUS_LABELS: Record<string, string> = {
  awaiting_payment: "On hold — payment",
  active: "Active",
  inactive: "Inactive",
};

/** Statuses that release the payment hold (§6). */
export const RELEASING_STATUSES = ["paid", "waived", "not_required"] as const;

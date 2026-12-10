"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton, TextField, selectClass } from "@/components/forms";
import { Textarea } from "@/components/ui/textarea";
import { initialActionState } from "@/lib/forms";
import { PAYMENT_STATUS_LABELS } from "@/lib/payments/labels";
import { updatePayment } from "../actions";

export function PaymentForm({
  org,
}: {
  org: { id: string; paymentStatus: string; paymentMethod: string; invoiceNumber: string; notes: string; amountDue: string };
}) {
  const [state, action] = useActionState(updatePayment, initialActionState);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="orgId" value={org.id} />
      <FormMessage state={state} />
      <Field label="Payment status" htmlFor="status">
        <select id="status" name="status" defaultValue={org.paymentStatus} className={selectClass}>
          {Object.entries(PAYMENT_STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Method" htmlFor="method">
        <select id="method" name="method" defaultValue={org.paymentMethod} className={selectClass}>
          <option value="">—</option>
          <option value="invoice">Invoice</option>
          <option value="card">Card</option>
        </select>
      </Field>
      <TextField name="invoice" label="Invoice number" defaultValue={org.invoiceNumber} />
      <TextField name="amountDue" label="Amount due (USD)" type="number" step="0.01" min={0} defaultValue={org.amountDue} />
      <Field label="Notes" htmlFor="notes">
        <Textarea id="notes" name="notes" rows={3} defaultValue={org.notes} />
      </Field>
      <SubmitButton className="h-9 font-semibold">Save payment</SubmitButton>
    </form>
  );
}

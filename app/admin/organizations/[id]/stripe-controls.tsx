"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/forms";
import { stripeCheckoutLink, stripeSendInvoice } from "../actions";
import type { ActionState } from "@/lib/forms";

export function StripeControls({ orgId }: { orgId: string }) {
  const [invState, sendInvoice] = useActionState<ActionState, FormData>(stripeSendInvoice, {});
  const [linkState, createLink] = useActionState<ActionState, FormData>(stripeCheckoutLink, {});
  const state = invState.ok || invState.error ? invState : linkState;
  return (
    <div className="grid gap-3">
      <FormMessage state={state} />
      <div className="flex flex-wrap gap-2">
        <form action={sendInvoice}>
          <input type="hidden" name="orgId" value={orgId} />
          <SubmitButton variant="outline" pendingLabel="Sending…">
            Send Stripe invoice
          </SubmitButton>
        </form>
        <form action={createLink}>
          <input type="hidden" name="orgId" value={orgId} />
          <SubmitButton variant="outline" pendingLabel="Creating…">
            Email card payment link
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}

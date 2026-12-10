"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/forms";
import { Input } from "@/components/ui/input";
import { initialActionState } from "@/lib/forms";
import { uploadMemberFile } from "../../actions";

export function UploadMembersForm({ associationId }: { associationId: string }) {
  const [state, action] = useActionState(uploadMemberFile, initialActionState);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="associationId" value={associationId} />
      <Input type="file" name="file" accept=".csv,.xlsx,.xls,text/csv" required />
      <FormMessage state={state} />
      <SubmitButton className="h-9 font-semibold" pendingLabel="Reading file…">
        Upload & map columns
      </SubmitButton>
    </form>
  );
}

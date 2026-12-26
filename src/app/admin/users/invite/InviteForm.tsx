"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import ActionForm from "@/components/ActionForm";
import { SelectField, TextField } from "@/components/form-fields";
import { postJson } from "@/lib/post-json";
import InviteResult, { outcomeOf, type InviteAnswer, type InviteOutcome } from "./InviteResult";

export default function InviteForm() {
  const router = useRouter();
  const [outcome, setOutcome] = useState<InviteOutcome | null>(null);

  async function invite(form: FormData): Promise<string | undefined> {
    setOutcome(null);
    const { data, error } = await postJson<InviteAnswer>("/api/admin/invite", Object.fromEntries(form));
    if (!data) return error;
    setOutcome(outcomeOf(data));
    router.refresh();
  }

  return (
    <div className="max-w-xl space-y-4">
      <InviteResult outcome={outcome} />
      <ActionForm action={invite} submitLabel="Send Invitation" clears wide>
        <TextField name="email" label="Email Address" type="email" required />
        <SelectField name="role" label="Role" required defaultValue="STAFF">
          <option value="VIEWER">Viewer - Can only view data</option>
          <option value="STAFF">Staff - Can check in students</option>
          <option value="ADMIN">Admin - Full access</option>
        </SelectField>
      </ActionForm>
    </div>
  );
}

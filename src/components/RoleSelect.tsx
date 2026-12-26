"use client";

import { useRef, useState } from "react";
import { USER_ROLES } from "@/lib/constants";
import { SELECT } from "./form-fields";

type Props = {
  userId: string;
  userEmail: string;
  currentRole: string;
  updateAction: (formData: FormData) => Promise<string | undefined>;
};

export default function RoleSelect({ userId, userEmail, currentRole, updateAction }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const [refusal, setRefusal] = useState("");

  const putBack = () => {
    if (selectRef.current) selectRef.current.value = currentRole;
  };

  const handleChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    if (confirm(`Change ${userEmail} role to ${event.target.value}?`)) formRef.current?.requestSubmit();
    else putBack();
  };

  return (
    <form
      ref={formRef}
      action={async (formData) => {
        const reason = (await updateAction(formData)) || "";
        setRefusal(reason);
        if (reason) putBack();
      }}
    >
      <input type="hidden" name="userId" value={userId} />
      {/* A saved form resets to the role it was first drawn with, so draw it again. */}
      <select
        key={currentRole}
        ref={selectRef}
        name="role"
        aria-label={`Role for ${userEmail}`}
        defaultValue={currentRole}
        onChange={handleChange}
        className={`${SELECT} min-w-28`}
      >
        {USER_ROLES.map((role) => (
          <option key={role} value={role}>
            {role}
          </option>
        ))}
      </select>
      {refusal && (
        <span role="alert" className="block whitespace-normal text-danger">
          {refusal}
        </span>
      )}
    </form>
  );
}

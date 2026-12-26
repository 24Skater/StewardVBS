"use client";

import type { ComponentPropsWithoutRef } from "react";
import { FormField, Input, Textarea, cn } from "@steward-apps/ui";

/** A field's `name` is also its id, so names must be unique on a page. */
type Labelled = { name: string; label: string; helpText?: string; className?: string };

export const SELECT =
  "h-11 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-surface";

export function TextField({
  name,
  label,
  helpText,
  className,
  ...input
}: Labelled & Omit<ComponentPropsWithoutRef<"input">, "className">) {
  return (
    <FormField htmlFor={name} label={label} helpText={helpText} required={input.required} className={className}>
      <Input id={name} name={name} {...input} className="h-11" />
    </FormField>
  );
}

export function TextareaField({
  name,
  label,
  helpText,
  className,
  ...textarea
}: Labelled & Omit<ComponentPropsWithoutRef<"textarea">, "className">) {
  return (
    <FormField htmlFor={name} label={label} helpText={helpText} required={textarea.required} className={className}>
      <Textarea id={name} name={name} {...textarea} />
    </FormField>
  );
}

/** The browser's own select: it opens the phone's picker and submits with the form. */
export function SelectField({
  name,
  label,
  helpText,
  className,
  ...select
}: Labelled & Omit<ComponentPropsWithoutRef<"select">, "className">) {
  return (
    <FormField htmlFor={name} label={label} helpText={helpText} required={select.required} className={className}>
      <select id={name} name={name} {...select} className={SELECT} />
    </FormField>
  );
}

export function CheckboxField({
  name,
  label,
  className,
  defaultChecked,
}: Labelled & { defaultChecked?: boolean }) {
  return (
    <label className={cn("flex min-h-11 items-center gap-3 text-sm text-foreground", className)}>
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="size-5 shrink-0 accent-primary"
      />
      {label}
    </label>
  );
}

"use client";

import { Field, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/useLoad";

type Group = { group: string; items: { id: string; name: string }[] };

/** Church calling picker, grouped; first option is "No calling right now" (decision 068). */
export function CallingSelect({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const groups = useLoad<Group[]>("callings", () => api("/api/callings/"));
  return (
    <Field label="Your calling" error={error} hint="Pick “No calling right now” if you don't have one.">
      {(id, desc) => (
        <select id={id} aria-describedby={desc} className={inputClass} value={value} onChange={(e) => onChange(e.target.value)} disabled={!groups.data}>
          <option value="">{groups.loading ? "Loading…" : "Choose…"}</option>
          {groups.data?.map((g) => g.group
            ? <optgroup key={g.group} label={g.group}>{g.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</optgroup>
            : g.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>))}
        </select>
      )}
    </Field>
  );
}

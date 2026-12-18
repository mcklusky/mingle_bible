/** Female / Male, as two buttons. Private: only the member sees it (used for Relief Society reminders). */
export function GenderPicker({ value, onChange, error }: { value: string; onChange: (v: "female" | "male") => void; error?: string }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">Gender</legend>
      <div className="flex gap-2">
        {(["female", "male"] as const).map((g) => (
          <button key={g} type="button" aria-pressed={value === g} onClick={() => onChange(g)}
            className={`min-h-11 flex-1 rounded-full text-sm font-semibold capitalize ${value === g ? "bg-navy text-white" : "bg-surface text-slate ring-1 ring-line hover:bg-mist hover:text-ink"}`}>
            {g}
          </button>
        ))}
      </div>
      <p className="mt-1 text-xs text-slate">Only you can see this.</p>
      {error && <p role="alert" className="mt-1 text-sm text-red-600">{error}</p>}
    </fieldset>
  );
}

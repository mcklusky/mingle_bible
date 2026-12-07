"use client";

import { useState } from "react";

import { Button, Card, Field, inputClass, LinkButton, Notice, PageTitle } from "@/components/ui";
import { api, ApiError } from "@/lib/api";

export default function FeedbackPage() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/feedback/", { method: "POST", body: { message } });
      setSent(true);
      setMessage("");
    } catch (err) {
      setError(err instanceof ApiError ? (err.field("message") ?? err.message) : "Sending failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageTitle>Send feedback</PageTitle>
      <Card>
        {sent ? (
          <div className="space-y-4">
            <Notice>Thank you! The team reads every message.</Notice>
            <Button variant="ghost" full onClick={() => setSent(false)}>Send more</Button>
            <LinkButton href="/" className="w-full">Back home</LinkButton>
          </div>
        ) : (
          <form onSubmit={send} className="space-y-4" noValidate>
            <Field label="What worked, what didn't, what's missing?" error={error} hint="Up to 2000 characters. Leaders and the app team will read this.">
              {(id, desc) => (
                <textarea id={id} aria-describedby={desc} aria-invalid={!!error} rows={6} maxLength={2000} required
                  className={`${inputClass} py-3`} value={message} onChange={(e) => setMessage(e.target.value)} />
              )}
            </Field>
            <Button type="submit" full busy={busy} disabled={!message.trim()}>Send</Button>
          </form>
        )}
      </Card>
    </div>
  );
}

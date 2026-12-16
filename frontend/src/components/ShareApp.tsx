"use client";

import { Check, Share2 } from "lucide-react";
import { useState } from "react";

import { Button, Card } from "@/components/ui";

const URL_ = "https://minglebible.com";
const TEXT = "Join us on Mingle Bible, the app for Young Single Adults in Ghana! Find YSA events, connect with friends and stay close to your community. Connect. Grow. Belong.";

/** "Invite friends": the phone's share sheet (WhatsApp, SMS…), or copy the invite on desktop. */
export function ShareApp() {
  const [copied, setCopied] = useState(false);

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: "Mingle Bible", text: TEXT, url: URL_ });
      else {
        await navigator.clipboard.writeText(`${TEXT} ${URL_}`);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch { /* share sheet dismissed */ }
  }

  return (
    <Card as="section" className="space-y-3">
      <div>
        <h2 className="font-display font-bold">Invite your friends</h2>
        <p className="text-sm text-slate">Share Mingle Bible with YSAs in your ward, stake or WhatsApp groups.</p>
      </div>
      <Button variant="secondary" full onClick={share} aria-live="polite">
        {copied ? <><Check className="size-5" aria-hidden /> Invite copied, paste it anywhere</> : <><Share2 className="size-5" aria-hidden /> Share Mingle Bible</>}
      </Button>
    </Card>
  );
}

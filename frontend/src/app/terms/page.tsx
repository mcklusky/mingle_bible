import Link from "next/link";

import { TextPage } from "@/components/TextPage";

export const metadata = { title: "Terms of use" };

export default function TermsPage() {
  return (
    <TextPage title="Terms of use" draft>
      <h2>Who can join</h2>
      <p>Mingle Bible is for young single adults aged 18 and over. Members are approved by their ward or gathering place leaders. Friends of the Church are welcome with limited access.</p>
      <h2>Your account</h2>
      <p>Sign in only with your own phone number. Keep your device secure, and don&apos;t share your QR code: it is your check-in pass.</p>
      <h2>How you use it</h2>
      <p>You agree to follow the <Link href="/guidelines" className="font-semibold text-navy underline">community guidelines</Link>. Leaders may hide content or limit, suspend or remove accounts that break them.</p>
      <h2>Your content</h2>
      <p>You own what you post. You allow Mingle Bible to show it to the people it is shared with. Don&apos;t post anything you don&apos;t have the right to share.</p>
      <h2>Privacy</h2>
      <p>How we handle your data is described in the <Link href="/privacy" className="font-semibold text-navy underline">privacy notice</Link>.</p>
      <h2>Changes</h2>
      <p>We may update these terms. We will tell you in the app when they change.</p>
    </TextPage>
  );
}

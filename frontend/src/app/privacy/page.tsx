import { TextPage } from "@/components/TextPage";

export const metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <TextPage title="Privacy" draft>
      <p>We collect only what Mingle Bible needs to work, and we never sell or share your personal data with third parties.</p>
      <h2>What we collect and why</h2>
      <ul>
        <li><strong>Phone number</strong>: to sign you in and send event reminders. Only you and authorised leaders in your area can see it, unless you choose to show it to event organisers.</li>
        <li><strong>Name, photo and bio</strong>: your profile, seen by your gathering place community.</li>
        <li><strong>Date of birth</strong>: to confirm you are 18 or over. It is never shown.</li>
        <li><strong>Stake and ward</strong>: to show you relevant events and route approvals to the right leaders.</li>
        <li><strong>Attendance</strong>: event check-ins, seen by you, the organisers and leaders in your area.</li>
        <li><strong>&ldquo;Learn more&rdquo; choice</strong>: only if you are a friend of the Church and ask to be connected with missionaries.</li>
      </ul>
      <h2>Your choices</h2>
      <ul>
        <li>Your phone number is hidden by default.</li>
        <li>Location data is removed from photos you upload.</li>
        <li>Your data is not shared with Church membership systems unless that is officially approved and you consent.</li>
        <li>You can delete your account yourself under Profile → Delete my account, or ask a leader to correct your details. Your personal data is removed straight away; backups rotate within 35 days.</li>
      </ul>
      <h2>The law</h2>
      <p>Mingle Bible follows Ghana&apos;s Data Protection Act, 2012 (Act 843).</p>
    </TextPage>
  );
}

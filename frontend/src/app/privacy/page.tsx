import { TextPage } from "@/components/TextPage";

export const metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <TextPage title="Privacy" draft>
      <p>We do not sell your personal data. We share only what is needed with service providers that operate Mingle Bible or deliver messages you request.</p>
      <h2>What we collect and why</h2>
      <ul>
        <li><strong>Phone number</strong>: to sign you in and, if you opt in under Profile, send event reminders and cancellation texts when push notifications do not reach you. Authorised leaders in your area can see it; event organisers can see it only if you choose to share it. The configured login or SMS provider processes it to deliver those messages.</li>
        <li><strong>Email address</strong>: when email login codes are enabled, it is used to deliver your sign-in code through the configured email provider.</li>
        <li><strong>Push subscription</strong>: if you enable browser notifications, your browser creates a subscription that lets Mingle Bible send notifications through your browser or device provider.</li>
        <li><strong>Name, photo and bio</strong>: your profile, seen by your gathering place community.</li>
        <li><strong>Date of birth</strong>: to confirm you are 18 or over. The year and your age are never shown. If you tick &ldquo;Celebrate my birthday with my gathering place&rdquo;, people there see the day and month on your birthday and can send you a wish. It is off by default.</li>
        <li><strong>Gender</strong>: optional, used only to send reminders meant for men or women (for example Relief Society).</li>
        <li><strong>Stake and ward</strong>: to show you relevant events and route approvals to the right leaders.</li>
        <li><strong>Posts, comments, messages and photos</strong>: what you share in feeds, groups and chats is seen by the people you share it with. Photos you add to an event album are seen by anyone who can see that event; you or the organiser can delete them.</li>
        <li><strong>Class work</strong>: answers, links and files you hand in for a class are seen only by you and that class&apos;s teacher and leaders, along with your grades and feedback.</li>
        <li><strong>Family history and service</strong>: ancestors, family history and service hours you record are kept for you and the leaders who review them.</li>
        <li><strong>Attendance</strong>: event check-ins, seen by you, the organisers and leaders in your area.</li>
        <li><strong>&ldquo;Learn more&rdquo; choice</strong>: only if you are a friend of the Church and ask to be connected with missionaries.</li>
        <li><strong>Study helper questions</strong>: if the AI study helper is turned on and you use it, your question is sent to Anthropic to write the answer. Your name and contact details are not sent.</li>
      </ul>
      <h2>Where your data is kept</h2>
      <p>Mingle Bible runs on Amazon Web Services (AWS), which stores the data and backups and sends sign-in emails for us.</p>
      <h2>Your choices</h2>
      <ul>
        <li>Your phone number is hidden by default.</li>
        <li>Event text messages are off by default and can be turned on or off under Profile. Login codes are separate.</li>
        <li>Browser notifications can be turned off in Profile or in your browser settings.</li>
        <li>Location data is removed from photos you upload.</li>
        <li>Your data is not shared with Church membership systems unless that is officially approved and you consent.</li>
        <li>You can delete your account yourself under Profile → Delete my account, or ask a leader to correct your details. Your personal data is removed straight away; copies in backups are deleted within 90 days.</li>
      </ul>
      <h2>The law</h2>
      <p>Mingle Bible follows Ghana&apos;s Data Protection Act, 2012 (Act 843).</p>
    </TextPage>
  );
}

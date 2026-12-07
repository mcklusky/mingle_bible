import { TextPage } from "@/components/TextPage";

export const metadata = { title: "Community guidelines" };

export default function GuidelinesPage() {
  return (
    <TextPage title="Community guidelines">
      <p>Mingle Bible is a place to connect, grow and belong. By using it you agree to:</p>
      <ol>
        <li>Treat others with kindness and respect.</li>
        <li>Keep language, images and conduct clean and appropriate.</li>
        <li>Not harass, bully, threaten or demean anyone.</li>
        <li>Not use Mingle Bible for dating requests, romantic solicitation or explicit content.</li>
        <li>Not post other people&apos;s personal information or photos without their consent.</li>
        <li>Not sell, scam, spam or advertise without approval.</li>
        <li>Not impersonate leaders, other users or the Church.</li>
        <li>Not share false or harmful information.</li>
        <li>Report anything that feels unsafe.</li>
      </ol>
      <h2>What happens when someone breaks them</h2>
      <p>
        Moderators can hide posts and comments, warn, limit or suspend accounts. Anything involving a risk of harm is
        passed to the stake leader straight away and, where appropriate, to the proper authorities.
      </p>
      <h2>Reporting</h2>
      <p>Use the Report button on any post or comment. Reports go to your gathering place moderators and are kept private.</p>
    </TextPage>
  );
}

import { TextPage } from "@/components/TextPage";
import { GUIDELINES } from "@/lib/guidelines";

export const metadata = { title: "Community guidelines" };

export default function GuidelinesPage() {
  return (
    <TextPage title="Community guidelines">
      <p>Mingle Bible is a place to connect, grow and belong. Everyone who joins agrees that they will:</p>
      <ol>
        {GUIDELINES.map((g) => <li key={g}>{g}</li>)}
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

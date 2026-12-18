// Self-check: run with `npx tsx src/lib/comeFollowMe.test.ts`.
import assert from "node:assert/strict";

import { cfmWeek } from "./comeFollowMe";

assert.equal(cfmWeek("2026-12-18")?.week, 51);
assert.match(cfmWeek("2026-12-18")!.url, /old-testament-2026\/51\?lang=eng$/);
assert.equal(cfmWeek("2026-12-27")?.reading, "Christmas");
assert.equal(cfmWeek("2025-12-01")?.upcoming, true);
assert.equal(cfmWeek("2026-12-28")?.upcoming, false);
assert.match(cfmWeek("2026-12-28")!.url, /new-testament-2027\/01\?lang=eng$/);
assert.equal(cfmWeek("2027-01-03")?.week, 1);
assert.equal(cfmWeek("2027-01-04")?.week, 2);
assert.equal(cfmWeek("2027-12-26")?.week, 52);
assert.equal(cfmWeek("2027-12-27"), null);
assert.match(cfmWeek("2027-02-10")!.url, /new-testament-2027\/07\?lang=eng$/);
// Every week follows the one before it with no gap or overlap.
for (let d = new Date("2025-12-29T12:00:00"); d < new Date("2027-12-27T12:00:00"); d.setDate(d.getDate() + 1)) {
  assert.ok(cfmWeek(d.toLocaleDateString("en-CA")), d.toDateString());
}
console.log("comeFollowMe ok");

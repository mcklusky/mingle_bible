// Self-check: run with `npx tsx src/lib/comeFollowMe.test.ts`.
import assert from "node:assert/strict";

import { cfmWeek } from "./comeFollowMe";

assert.equal(cfmWeek("2026-12-18")?.week, 1);
assert.equal(cfmWeek("2026-12-18")?.upcoming, true);
assert.equal(cfmWeek("2026-12-28")?.upcoming, false);
assert.equal(cfmWeek("2027-01-03")?.week, 1);
assert.equal(cfmWeek("2027-01-04")?.week, 2);
assert.equal(cfmWeek("2027-12-26")?.week, 52);
assert.equal(cfmWeek("2027-12-27"), null);
assert.match(cfmWeek("2027-02-10")!.url, /new-testament-2027\/07\?lang=eng$/);
console.log("comeFollowMe ok");

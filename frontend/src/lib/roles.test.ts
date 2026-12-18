// Self-check: npx tsx src/lib/roles.test.ts
import assert from "node:assert/strict";

import { announceTo } from "./roles";
import type { Me } from "./types";

const me = (...roles: [string, string][]) =>
  ({ status: "active", roles: roles.map(([role, scope_type]) => ({ role, scope_type, scope_id: "x" })) }) as unknown as Me;

assert.deepEqual(announceTo(me(["ward_rep", "ward"])), { ward: true, stake: false });
assert.deepEqual(announceTo(me(["stake_leader", "stake"])), { ward: true, stake: true });
assert.deepEqual(announceTo(me(["gp_admin", "gathering_place"])), { ward: false, stake: false });
assert.deepEqual(announceTo(me(["moderator", "stake"])), { ward: false, stake: false });
assert.deepEqual(announceTo(null), { ward: false, stake: false });
console.log("roles ok");

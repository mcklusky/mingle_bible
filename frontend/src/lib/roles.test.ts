// Self-check: npx tsx src/lib/roles.test.ts
import assert from "node:assert/strict";

import { announceTo } from "./roles";
import type { Me } from "./types";

const me = (...roles: [string, string][]) =>
  ({ status: "active", roles: roles.map(([role, scope_type]) => ({ role, scope_type, scope_id: "x" })) }) as unknown as Me;

const none = { ward: false, stake: false, gathering_place: false };
assert.deepEqual(announceTo(me(["ward_rep", "ward"])), { ...none, ward: true });
assert.deepEqual(announceTo(me(["stake_leader", "stake"])), { ward: true, stake: true, gathering_place: true });
assert.deepEqual(announceTo(me(["gp_admin", "gathering_place"])), { ...none, gathering_place: true });
assert.deepEqual(announceTo(me(["moderator", "stake"])), none);
assert.deepEqual(announceTo(null), none);
console.log("roles ok");

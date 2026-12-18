import type { Me } from "./types";

// Mirrors the backend role maps (accounts/permissions.py). UI hints only: the API decides what is allowed.
const POWERS = {
  approve: ["ward_rep", "stake_leader", "regional_leader", "national_admin"],
  events: ["ward_rep", "gp_admin", "stake_leader", "regional_leader", "national_admin"],
  moderate: ["gp_admin", "stake_leader", "moderator", "regional_leader", "national_admin"],
  suspend: ["stake_leader", "moderator", "regional_leader", "national_admin"],
} as const;

export type Power = keyof typeof POWERS;

export function can(me: Me | null, power: Power) {
  return !!me && me.status === "active" && me.roles.some((r) => (POWERS[power] as readonly string[]).includes(r.role));
}

export function isLeader(me: Me | null) {
  return can(me, "events");
}

export function hasLeaderTools(me: Me | null) {
  return (Object.keys(POWERS) as Power[]).some((p) => can(me, p));
}

/** Which announcement feeds the leader's event roles reach (a stake role also covers its wards). UI hint only. */
export function announceTo(me: Me | null) {
  const scopes = can(me, "events") ? me!.roles.filter((r) => (POWERS.events as readonly string[]).includes(r.role)).map((r) => r.scope_type) : [];
  const wide = scopes.some((s) => ["stake", "region", "country"].includes(s));
  return { ward: wide || scopes.includes("ward"), stake: wide, gathering_place: wide || scopes.includes("gathering_place") };
}

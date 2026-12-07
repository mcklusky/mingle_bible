import type { Me } from "./types";

const LEADER_ROLES = ["ward_rep", "gp_admin", "stake_leader", "national_admin"];

/** UI hint only: shows leader controls. The API decides what is actually allowed. */
export function isLeader(me: Me | null) {
  return !!me?.roles.some((r) => LEADER_ROLES.includes(r.role)) && me.status === "active";
}

import type { CourseCategory, EnrollmentStatus } from "./types";

export const CATEGORY: Record<CourseCategory, string> = {
  institute: "Institute",
  come_follow_me: "Come, Follow Me",
  pathway: "PathwayConnect",
  skills: "Skills",
};

export const ENROLLMENT: Record<EnrollmentStatus, string> = {
  pending: "Waiting for approval",
  enrolled: "You're enrolled",
  completed: "Completed",
  dropped: "",
  rejected: "Not approved",
};

export const dateRange = (from: string | null, to: string | null) => {
  const f = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return from && to ? `${f(from)} – ${f(to)}` : from ? `From ${f(from)}` : "";
};

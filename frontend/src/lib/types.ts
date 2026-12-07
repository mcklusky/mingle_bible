// Shapes returned by the Django API (see docs/api/*.md and backend serializers).

export type UUID = string;
export type Status = "pending" | "active" | "limited" | "suspended" | "deleted";

export type Role = { role: string; scope_type: string; scope_id: UUID };

export type Me = {
  id: UUID;
  phone: string;
  email: string | null;
  first_name: string;
  last_name: string;
  display_name: string;
  bio: string;
  photo: string | null;
  interests: UUID[];
  privacy_show_phone: boolean;
  wants_to_learn_more: boolean;
  membership_type: "" | "member" | "friend";
  ward: UUID | null;
  stake: UUID | null;
  home_gathering_place: UUID | null;
  status: Status;
  suspended_until: string | null;
  onboarded: boolean;
  approval: { decision: "approved" | "rejected"; reason: string; decided_at: string } | null;
  roles: Role[];
};

export type Named = { id: UUID; name: string };
export type GatheringPlace = Named & { address: string };

export type RegistrationStatus = "pending" | "confirmed" | "rejected" | "cancelled" | "waitlist";

export type Event = {
  id: UUID;
  title: string;
  description: string;
  gathering_place: UUID;
  gathering_place_name: string;
  audience_scope: "ward" | "stake" | "gathering_place" | "national";
  audience_scope_id: UUID;
  friends_welcome: boolean;
  starts_at: string;
  ends_at: string;
  venue_name: string;
  venue_address: string;
  map_url: string;
  capacity: number | null;
  registration_deadline: string | null;
  requires_approval: boolean;
  cost_text: string;
  requirements: string;
  cover_image: string | null;
  status: "draft" | "published" | "cancelled" | "completed";
  organizer: string;
  confirmed_count: number;
  spots_left: number | null;
  my_registration: RegistrationStatus | null;
  can_manage: boolean;
  share_url: string;
  whatsapp_url: string;
};

export type Page<T> = { next: string | null; previous: string | null; results: T[] };
export type CountPage<T> = Page<T> & { count: number };

export type Author = { id: UUID; display_name: string; photo: string | null };
export type ReactionType = "like" | "love" | "pray" | "celebrate";

export type Post = {
  id: UUID;
  feed_type: "gathering_place" | "ward" | "stake" | "group";
  feed_id: UUID;
  author: Author;
  text: string;
  images: { url: string; width: number; height: number }[];
  status: "visible" | "pending_review" | "hidden" | "deleted";
  is_announcement: boolean;
  is_pinned: boolean;
  comment_count: number;
  reactions: Record<ReactionType, number>;
  my_reaction: ReactionType | null;
  created_at: string;
};

export type FeedPage = Page<Post> & { pinned?: Post[] };

export type Comment = { id: UUID; post: UUID; author: Author; text: string; created_at: string };

export type Group = {
  id: UUID;
  gathering_place: UUID;
  gathering_place_name: string;
  name: string;
  description: string;
  cover_image: string | null;
  is_active: boolean;
  member_count: number;
  my_role: "member" | "admin" | null;
  can_manage: boolean;
};

export type Notification = {
  id: UUID;
  type: string;
  title: string;
  body: string;
  link: string;
  read_at: string | null;
  created_at: string;
};

export type PendingMember = {
  id: UUID; first_name: string; last_name: string; display_name: string; photo: string | null;
  phone: string; ward: string; stake: string; created_at: string;
};

export type Registration = {
  id: UUID; status: RegistrationStatus; name: string; membership_type: "member" | "friend";
  ward: string | null; phone: string | null; checked_in_at: string | null; created_at: string;
};

export type EventReport = {
  event: { id: UUID; title: string; starts_at: string; status: Event["status"]; capacity: number | null };
  registrations: Record<RegistrationStatus, number>;
  confirmed: { members: number; friends: number };
  checked_in: { members: number; friends: number; total: number; qr: number; manual: number };
  attendance_rate: number | null;
  by_ward: { ward: string | null; stake: string | null; confirmed: number; checked_in: number }[];
};

export type ManagedEvent = {
  id: UUID; title: string; starts_at: string; status: Event["status"]; audience_scope: Event["audience_scope"];
  confirmed: number; checked_in: number; attendance_rate: number | null;
};

export type CheckInMember = { id: UUID; display_name: string; photo: string | null; membership_type: string; ward: string | null };

export type CheckInResult = {
  result: "checked_in" | "already_checked_in" | "invalid_qr" | "not_registered" | "registration_not_confirmed" | "member_not_eligible" | "event_not_open";
  detail: string; member?: CheckInMember; checked_in_at?: string; registration_status?: RegistrationStatus;
};

export type ModTarget = { id: UUID; text: string; status: Post["status"]; author: { id: UUID; display_name: string } };
export type ModQueue = {
  reports: { id: UUID; target_type: "post" | "comment"; target_id: UUID; reason: string; text: string; created_at: string; target: ModTarget }[];
  pending_posts: ModTarget[];
};

export type AudienceOption = { audience: Event["audience_scope"]; id: UUID; name: string };

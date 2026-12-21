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
  celebrate_birthday: boolean;
  sms_event_updates: boolean;
  wants_to_learn_more: boolean;
  language: "en" | "tw" | "gaa";
  membership_type: "" | "member" | "friend";
  calling: string;
  gender: "" | "female" | "male";
  theme: "" | "light" | "dark" | "system";
  sounds: Record<string, string>;
  ward: UUID | null;
  stake: UUID | null;
  home_gathering_place: UUID | null;
  status: Status;
  suspended_until: string | null;
  onboarded: boolean;
  approval: { decision: "applied" | "approved" | "rejected"; reason: string; decided_at: string } | null;
  roles: Role[];
};

export type Named = { id: UUID; name: string };
export type GatheringPlace = Named & { address: string };

export type RegistrationStatus = "pending" | "confirmed" | "rejected" | "cancelled" | "waitlist";

export type EventKind = "activity" | "service" | "temple_trip" | "devotional" | "conference";
export type Event = {
  id: UUID;
  kind: EventKind;
  pickup_points: string[];
  title: string;
  description: string;
  gathering_place: UUID;
  gathering_place_name: string;
  audience_scope: "ward" | "stake" | "region" | "gathering_place" | "national";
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
  price: string | null;
  momo_number: string;
  momo_name: string;
  requirements: string;
  cover_image: string | null;
  status: "draft" | "published" | "cancelled" | "completed";
  organizer: string;
  confirmed_count: number;
  spots_left: number | null;
  my_registration: RegistrationStatus | null;
  my_payment: PaymentStatus | null;
  can_manage: boolean;
  share_url: string;
  whatsapp_url: string;
};

export type Page<T> = { next: string | null; previous: string | null; results: T[] };
export type CountPage<T> = Page<T> & { count: number };

export type Author = { id: UUID; display_name: string; photo: string | null };
export type ReactionType = "like" | "love" | "care" | "haha" | "wow" | "sad" | "pray" | "celebrate";

export type Post = {
  id: UUID;
  feed_type: "gathering_place" | "ward" | "stake" | "group" | "course";
  feed_id: UUID;
  author: Author;
  topic: "" | "study" | "devotional" | "spotlight";
  title: string;
  text: string;
  images: { url: string; width: number; height: number }[];
  status: "visible" | "pending_review" | "hidden" | "deleted";
  is_announcement: boolean;
  is_pinned: boolean;
  comment_count: number;
  reactions: Record<ReactionType, number>;
  my_reaction: ReactionType | null;
  latest_comments: Comment[];
  created_at: string;
};

export type FeedPage = Page<Post> & { pinned?: Post[] };

export type Comment = { id: UUID; post: UUID; author: Author; text: string; parent?: UUID | null; like_count?: number; liked?: boolean; created_at: string };

export type Group = {
  id: UUID;
  gathering_place: UUID;
  gathering_place_name: string;
  name: string;
  description: string;
  cover_image: string | null;
  is_active: boolean;
  is_private: boolean;
  member_count: number;
  my_role: "member" | "admin" | null;
  my_join_request_status: "pending" | "approved" | "rejected" | "cancelled" | null;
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
  ward: string | null; phone: string | null; pickup_point: string; checked_in_at: string | null; created_at: string;
  payment_status: PaymentStatus | null; payment_method: "momo" | "cash" | null; payment_reference: string | null;
};

export type PaymentStatus = "submitted" | "confirmed" | "rejected";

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
  result: "checked_in" | "already_checked_in" | "invalid_qr" | "not_registered" | "registration_not_confirmed" | "member_not_eligible" | "event_not_open" | "event_not_available" | "event_full" | "walk_in_unavailable";
  detail: string; member?: CheckInMember; checked_in_at?: string; registration_status?: RegistrationStatus; walk_in?: boolean;
};

export type ModTarget = { id: UUID; text: string; status: Post["status"]; author: { id: UUID; display_name: string }; image: string | null };
export type ReportTarget = "post" | "comment" | "photo" | "status" | "reel" | "reel_cmt" | "status_cmt" | "photo_cmt";
export type ModQueue = {
  reports: { id: UUID; target_type: ReportTarget; target_id: UUID; reason: string; text: string; created_at: string; target: ModTarget }[];
  pending_posts: ModTarget[];
  pending_statuses?: ModTarget[];
  pending_reels?: ModTarget[];
};

export type AudienceOption = { audience: Event["audience_scope"]; id: UUID; name: string };

// ---------- Learning (R2) ----------
export type CourseCategory = "institute" | "come_follow_me" | "pathway" | "skills";
export type EnrollmentStatus = "pending" | "enrolled" | "completed" | "dropped" | "rejected";
export type Person = { id: UUID; display_name: string; photo: string | null };
export type PersonProfile = Person & {
  bio: string;
  connection: "connected" | "requested" | "incoming" | "declined" | null;
  can_request: boolean;
  recent_posts: { id: UUID; title: string; text: string; created_at: string }[];
};

export type Course = {
  id: UUID;
  gathering_place: UUID;
  gathering_place_name: string;
  title: string;
  description: string;
  category: CourseCategory;
  teacher: UUID | null;
  teacher_name: string | null;
  schedule: string;
  mode: "in_person" | "online";
  venue: string;
  meeting_url: string;
  capacity: number | null;
  requires_approval: boolean;
  starts_on: string | null;
  ends_on: string | null;
  is_published: boolean;
  enrolled_count: number;
  my_enrollment: EnrollmentStatus | null;
  can_manage: boolean;
};

export type Lesson = { id: UUID; course: UUID; title: string; content: string; scriptures: string; order: number; done: boolean };

export type ClassSession = {
  id: UUID; course: UUID; course_title: string; starts_at: string; lesson: UUID | null; lesson_title: string | null;
  teacher: UUID | null; teacher_name: string | null; note: string; attended: number | null;
};

export type QuizQuestion = { id?: UUID; text: string; choices: string[]; answer?: number; order?: number };
export type Quiz = {
  id: UUID; course: UUID; lesson: UUID | null; title: string; pass_mark: number; is_published: boolean;
  questions: QuizQuestion[]; best_score: number | null; passed: boolean;
};

export type EnrollmentRow = { id: UUID; user: Person; status: EnrollmentStatus; created_at: string; completed_at: string | null; certificate: string | null };
export type LearnerProgressRow = {
  user: Person; status: "enrolled" | "completed"; lessons_done: number; lessons_total: number;
  quizzes: { id: UUID; title: string; best_score: number | null; latest_score: number | null; passed: boolean }[];
  assignments: { id: UUID; title: string; points: number; submitted: boolean; late: boolean; score: number | null }[];
};
export type CourseProgress = {
  lessons_done: number; lessons_total: number; sessions_attended: number; sessions_held: number;
  quizzes_passed: number; quizzes_total: number; assignments_done: number; assignments_total: number; status: EnrollmentStatus | null; certificate: string | null;
};
export type Submission = {
  id: UUID; user: Person; text: string; link: string; file_name: string; file_type: string; submitted_at: string; late: boolean;
  score: number | null; rubric_scores: number[] | null; feedback: string; graded_at: string | null;
};
export type Assignment = {
  id: UUID; course: UUID; course_title: string; lesson: UUID | null; title: string; instructions: string; due_at: string | null;
  points: number; rubric: RubricRow[]; is_published: boolean; submitted_count: number | null; ungraded_count: number | null;
  my_submission: Submission | null; can_manage?: boolean;
};
export type RubricRow = { criterion: string; points: number };
export type CalendarItem = {
  kind: "session" | "assignment"; id: UUID; title: string; course: UUID; course_title: string; at: string; note: string; teaching: boolean;
};
export type LearningTodo = {
  due: { id: UUID; title: string; course: UUID; course_title: string; due_at: string | null; points: number }[];
  to_grade: { id: UUID; title: string; course_title: string; waiting: number }[];
};
export type Certificate = { code: string; name: string; course: string; gathering_place: string; created_at: string };

// ---------- Messaging (R2) ----------
export type PersonWithConnection = Person & { connection: "connected" | "requested" | "incoming" | null };
export type ConnectionRow = { id: UUID; user: Person; since: string };
export type Connections = { connected: ConnectionRow[]; incoming: ConnectionRow[]; outgoing: ConnectionRow[]; can_request: boolean };
export type ChatMessage = { id: UUID; mine: boolean; text: string; hidden: boolean; image?: string | null; audio?: string | null; audio_seconds?: number | null; video?: string | null; video_poster?: string | null; video_state?: string; created_at: string; read: boolean; reactions?: { type: ReactionType; mine: boolean }[]; reply_to?: { id: UUID; mine: boolean; text: string; hidden: boolean } | null };
export type ConversationRow = { user: Person; last: ChatMessage | null; unread: number; connected: boolean };
export type ThreadData = { user: Person; connected: boolean; messages: ChatMessage[]; more: boolean };

export type StatusItem = { id: UUID; author: { id: UUID; display_name: string; photo: string | null }; text: string; image: string | null; background: string; status: string; comment_count?: number; created_at: string; expires_at: string };
export type StatusGroup = { author: StatusItem["author"]; items: StatusItem[] };

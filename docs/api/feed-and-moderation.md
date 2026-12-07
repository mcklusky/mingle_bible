# Feed, comments, reactions, reports, moderation API

All endpoints need a Bearer token and a finished sign-up (`403` otherwise). Errors carry `detail`.

## Who can do what
- **Read:** gathering place feeds: anyone signed up. Ward/stake feeds: approved members of that ward/stake, plus moderators of it. Others get `403` on the feed and `404` on single posts.
- **Post:** `active` or `limited` users, to their home gathering place, their ward or their stake; event-managing leaders also to feeds in their scope. `pending` and `suspended` users get `403`.
- **Review:** posts by `limited` users (friends, warned members) start as `pending_review` until they have been checked in to any event. Only the author and moderators see them.
- **Comment and react:** `active`/`limited` users, on visible posts they can read.
- **Moderate (hide, restore, approve, dismiss):** gathering place admin (their place), stake YSA leader (their stake's ward and stake feeds and places serving the stake), moderator (gathering place or stake scope), national admin. Ward reps cannot. Outside scope: `404`.

## Posts
| Method | Path | Body / query | Response |
|---|---|---|---|
| GET | `/api/posts/` | `?feed_type=gathering_place\|ward\|stake&feed_id=` (default: my gathering place) | cursor page `{next, previous, results}`, newest first, 20 per page |
| POST | `/api/posts/` | JSON `{feed_type, feed_id, text}` or multipart with up to 4 `upload_images` (JPG/PNG/WebP ≤5 MB, stored as ≤1280 px WebP without EXIF) | `201` post |
| GET / DELETE | `/api/posts/<id>/` | DELETE: author only (`403` otherwise) | post / `204` |

Post: `{id, feed_type, feed_id, author{id, display_name, photo}, text, images[{url, width, height}], status, is_announcement, is_pinned, comment_count, reactions{like, love, pray, celebrate}, my_reaction, created_at}`. Text up to 2000 characters; text or at least one image is required.

## Comments and reactions
| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/api/posts/<id>/comments/` | | cursor page, oldest first, 50 per page |
| POST | `/api/posts/<id>/comments/` | `{text}` (≤1000) | `201`; `403` while the post is pending review |
| DELETE | `/api/comments/<id>/` | author only | `204` / `404` |
| PUT | `/api/posts/<id>/reaction/` | `{type: like\|love\|pray\|celebrate}` | `200`; one reaction per person, PUT replaces it |
| DELETE | `/api/posts/<id>/reaction/` | | `204` |

## Reports
`POST /api/reports/` `{target_type: post|comment, target_id, reason, text?}` → `201 {id, target_type, target_id, reason, text, status, created_at}`.
Reasons: `inappropriate, harassment, dating, personal_info, spam, impersonation, false_info, other`. Reporting the same thing again while the first report is open returns the existing report. Content the reporter can't see: `404`.

## Moderation
| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/api/moderation/queue/` | | `{reports: [report + target{id, text, status, author}], pending_posts: [target]}` in my scope |
| POST | `/api/moderation/<post\|comment>/<id>/` | `{action: hide\|restore\|approve, reason}`; reason required for hide | `{id, status, reports_closed}` |
| POST | `/api/moderation/reports/<id>/dismiss/` | `{outcome?}` | report |

`hide`: from visible or pending_review → hidden, and closes all open reports on it as `actioned`. `restore`: hidden → visible. `approve`: pending_review → visible. Any other change is refused with `409`. Every action is written to the audit log.

## Warn, suspend, reinstate users
`POST /api/moderation/users/<user_id>/` `{action: warn|suspend|reinstate, reason}` → `{id, status}`

| Action | From | To | Who |
|---|---|---|---|
| `warn` | active, limited | limited (posts need review again) | gathering place admin, stake YSA leader, moderator, national admin |
| `suspend` | active, limited | suspended (can log in, can't post or register) | stake YSA leader, moderator, national admin |
| `reinstate` | limited (warned member), suspended | active for members, limited for friends | as warn; lifting a suspension needs suspend rights |

Only ordinary users whose ward or home gathering place is in the caller's moderation scope; leaders (anyone with an active role) and the caller themselves give `404`. `reason` is required for warn and suspend and is sent to the person as a notification. Wrong state: `409`. Suspend without suspend rights: `403`. Every action is audited (`user_warn`, `user_suspend`, `user_reinstate`).
Suspensions have no end date yet: lift them with `reinstate`.

## Announcements and pinning
- `POST /api/posts/` with `"is_announcement": true` — only for leaders who manage the feed (same scope as creating events there) and group admins in their group. Never goes to review. `403` otherwise.
- `POST /api/posts/<id>/pin/` `{pinned: true|false}` — same people. `404` otherwise.
- Feed responses without a `cursor` include `pinned: [...]` (newest first) above `results`; pinned posts are left out of `results`.

## Groups
Interest groups belong to one gathering place. Group feed: `/api/posts/?feed_type=group&feed_id=<group id>`, readable by members and by moderators of the gathering place; members can post.

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/groups/` | anyone signed up | active groups at `?gathering_place=` (default: mine), or `?mine=1`. Each includes `is_private` and the caller's `my_join_request_status` |
| POST | `/api/groups/` | leaders of that gathering place | `{gathering_place, name, description?, is_private?}`; creator becomes group admin; name unique per place (case-insensitive) |
| GET / PATCH | `/api/groups/<id>/` | PATCH: managers | managers = leaders of the place and the group's admins; `is_active: false` archives; can't move to another place |
| POST | `/api/groups/<id>/join/` | `active`/`limited` users | Public groups join immediately; private groups create a pending request and notify group admins |
| POST | `/api/groups/<id>/cancel-join-request/` | requester | cancels the caller's pending request |
| GET / POST | `/api/groups/<id>/join-requests/` | managers | GET pending requests; POST `{id, approve}` to decide; approval adds the member and notifies them |
| POST | `/api/groups/<id>/leave/` | members | `204`; the last admin of an active group must promote another admin first |
| GET | `/api/groups/<id>/members/` | members and managers | `[{user{id, display_name, photo}, role, created_at}]` |
| POST / DELETE | `/api/groups/<id>/members/<user_id>/` | managers | POST `{role: member\|admin}`; DELETE removes. Active groups must keep at least one admin. |
| PUT | `/api/groups/<id>/cover/` | managers | multipart `cover_image` |

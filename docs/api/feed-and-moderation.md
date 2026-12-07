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

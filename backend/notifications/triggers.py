"""What each product event tells whom. All notification wording lives here."""
from accounts.models import User

from .models import Notification
from .service import notify

T = Notification.Type
REACHABLE = (User.Status.ACTIVE, User.Status.LIMITED)


def member_decided(member, approved, reason=""):
    if approved:
        notify([member], T.MEMBER_APPROVED, "Welcome to Mingle Bible!", "Your membership is approved.", "/")
    else:
        notify([member], T.MEMBER_REJECTED, "Your membership was not approved", reason, "/profile")


def ward_change_decided(change):
    if change.status == "approved":
        body = f"Your ward is now {change.target_ward.name}."
        title = "Ward transfer approved"
    else:
        body = change.reason or "Your ward transfer was not approved."
        title = "Ward transfer not approved"
    notify([change.user], T.ACCOUNT, title, body, "/profile")


def name_change_decided(change):
    if change.status == "approved":
        title, body = "Name change approved", f"Your name is now {change.first_name} {change.last_name}."
    else:
        title, body = "Name change not approved", change.reason or "Your name change was not approved."
    notify([change.user], T.ACCOUNT, title, body, "/profile")


def member_conversion_decided(conversion):
    if conversion.status == "approved":
        title = "Your membership is approved"
        body = f"You are now a member in {conversion.target_ward.name} ward."
    else:
        title = "Your member request was not approved"
        body = conversion.reason or "Your request to become a member was not approved."
    notify([conversion.user], T.ACCOUNT, title, body, "/profile")


REGISTRATION_TEXT = {
    "confirmed": "You're in",
    "waitlist": "You're on the waitlist",
    "rejected": "Registration declined",
}


def registration_changed(reg):
    title = REGISTRATION_TEXT.get(reg.status)
    if title:
        notify([reg.user], T.REGISTRATION, f"{title}: {reg.event.title}", "", f"/events/{reg.event_id}")


def group_join_request_created(join_request):
    admins = User.objects.filter(
        group_memberships__group=join_request.group,
        group_memberships__role="admin",
        status=User.Status.ACTIVE,
    ).exclude(pk=join_request.user_id).distinct()
    notify(
        admins, T.ACCOUNT, f"Join request: {join_request.group.name}",
        f"{join_request.user.display_name or 'Someone'} asked to join the group.",
        f"/groups/{join_request.group_id}/manage",
    )


def group_join_request_decided(join_request):
    if join_request.status == "approved":
        title, body = "Group request approved", f"You joined {join_request.group.name}."
    else:
        title, body = "Group request declined", f"Your request to join {join_request.group.name} was declined."
    notify([join_request.user], T.ACCOUNT, title, body, f"/groups/{join_request.group_id}")


def event_cancelled(event):
    from events.models import Registration

    users = [r.user for r in event.registrations.filter(status__in=Registration.ACTIVE).select_related("user")]
    notify(users, T.EVENT_CANCELLED, f"Cancelled: {event.title}", "This event has been cancelled.",
           f"/events/{event.id}", sms_fallback=True)


def feed_audience(post):
    """Everyone who can read the post's feed and can be reached."""
    from community.models import Post

    F = Post.Feed
    users = User.objects.filter(status__in=REACHABLE)
    if post.feed_type == F.GATHERING_PLACE:
        users = users.filter(home_gathering_place_id=post.feed_id)
    elif post.feed_type == F.WARD:
        users = users.filter(membership_type=User.Membership.MEMBER, ward_id=post.feed_id)
    elif post.feed_type == F.STAKE:
        users = users.filter(membership_type=User.Membership.MEMBER, ward__stake_id=post.feed_id)
    elif post.feed_type == F.COURSE:
        users = users.filter(enrollments__course_id=post.feed_id, enrollments__status__in=["enrolled", "completed"])
    else:
        users = users.filter(group_memberships__group_id=post.feed_id)
    return users.exclude(pk=post.author_id).distinct()


def announcement(post):
    notify(feed_audience(post).iterator(), T.ANNOUNCEMENT, "New announcement", post.text[:140], f"/posts/{post.id}")


def new_comment(comment):
    """A reply tells the person replied to; a new comment tells the post's author."""
    post = comment.post
    target, what = (comment.parent.author, "replied to your comment") if comment.parent else (post.author, "commented on your post")
    if target.pk != comment.author_id and target.status in REACHABLE:
        notify([target], T.COMMENT, f"{comment.author.display_name} {what}", comment.text[:140], f"/posts/{post.id}")


def new_reel_comment(comment):
    """A reply tells the person replied to; a new comment tells the reel's author."""
    target, what = (comment.parent.author, "replied to your comment") if comment.parent else (comment.reel.author, "commented on your reel")
    if target.pk != comment.author_id and target.status in REACHABLE:
        notify([target], T.COMMENT, f"{comment.author.display_name} {what}", comment.text[:140], "/reels")


def new_status_comment(comment):
    target, what = (comment.parent.author, "replied to your comment") if comment.parent else (comment.status_update.author, "commented on your status")
    if target.pk != comment.author_id and target.status in REACHABLE:
        notify([target], T.COMMENT, f"{comment.author.display_name} {what}", comment.text[:140], "/")


def new_photo_comment(comment):
    target, what = (comment.parent.author, "replied to your comment") if comment.parent else (comment.photo.author, "commented on your photo")
    if target.pk != comment.author_id and target.status in REACHABLE:
        notify([target], T.COMMENT, f"{comment.author.display_name} {what}", comment.text[:140], f"/events/{comment.photo.event_id}")


def content_hidden(obj, reason, reporter_ids):
    kind = type(obj).__name__
    if hasattr(obj, "event_id"):  # an event photo
        link, what = f"/events/{obj.event_id}", "photo"
    elif kind == "PhotoComment":
        link, what = f"/events/{obj.photo.event_id}", "comment"
    elif kind in ("Reel", "ReelComment"):
        link, what = "/reels", "reel" if kind == "Reel" else "comment"
    elif kind in ("StatusUpdate", "StatusComment"):
        link, what = "/", "status" if kind == "StatusUpdate" else "comment"
    else:
        link, what = f"/posts/{getattr(obj, 'post_id', obj.pk)}", "post or comment"
    notify([obj.author], T.CONTENT_HIDDEN, f"Your {what} was hidden", reason, "/guidelines")
    notify(User.objects.filter(pk__in=reporter_ids), T.REPORT_OUTCOME, "Thanks for your report",
           "We reviewed it and removed the content.", link)


def report_dismissed(report):
    notify([report.reporter], T.REPORT_OUTCOME, "Thanks for your report",
           "We reviewed it and it doesn't break the community guidelines.", "")


ACCOUNT_TEXT = {
    "warn": "You've received a warning",
    "suspend": "Your account is suspended",
    "reinstate": "Your account is back to normal",
}


def account_action(user, action, reason):
    notify([user], T.ACCOUNT, ACCOUNT_TEXT[action], reason, "/guidelines")

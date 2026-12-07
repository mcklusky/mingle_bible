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


REGISTRATION_TEXT = {
    "confirmed": "You're in",
    "waitlist": "You're on the waitlist",
    "rejected": "Registration declined",
}


def registration_changed(reg):
    title = REGISTRATION_TEXT.get(reg.status)
    if title:
        notify([reg.user], T.REGISTRATION, f"{title}: {reg.event.title}", "", f"/events/{reg.event_id}")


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
    post = comment.post
    if post.author_id != comment.author_id and post.author.status in REACHABLE:
        notify([post.author], T.COMMENT, f"{comment.author.display_name} commented on your post",
               comment.text[:140], f"/posts/{post.id}")


def content_hidden(obj, reason, reporter_ids):
    link = f"/posts/{getattr(obj, 'post_id', obj.pk)}"
    notify([obj.author], T.CONTENT_HIDDEN, "Your post or comment was hidden", reason, "/guidelines")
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

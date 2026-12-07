"""Who can read, write and moderate which feeds. Feed types match org scopes: ward, stake, gathering_place."""
from django.db.models import Q

from accounts.models import User
from accounts.permissions import EVENT_MANAGER_ROLES, MODERATOR_ROLES, scoped_places

from .models import Comment, ContentStatus, Post

F = Post.Feed
CAN_INTERACT = (User.Status.ACTIVE, User.Status.LIMITED)


def _own_feeds(user):
    """{feed_type: id} of the ward/stake feeds the user belongs to (approved members only)."""
    if user.membership_type != User.Membership.MEMBER or user.status == User.Status.PENDING or not user.ward_id:
        return {}
    return {F.WARD: user.ward_id, F.STAKE: user.ward.stake_id}


def _scope_q(places):
    q = Q(pk__in=[])
    for feed in F.values:
        q |= Q(feed_type=feed, feed_id__in=places[feed].values("id"))
    return q


def moderated_q(user):
    """Posts in feeds the user moderates."""
    return _scope_q(scoped_places(user, MODERATOR_ROLES))


def readable_q(user):
    """Feeds the user may read. Gathering place feeds are open to everyone signed up (like public events)."""
    q = Q(feed_type=F.GATHERING_PLACE)
    for feed, fid in _own_feeds(user).items():
        q |= Q(feed_type=feed, feed_id=fid)
    return q | moderated_q(user)


def visible_posts(user):
    shown = Q(status=ContentStatus.VISIBLE) | Q(author=user, status=ContentStatus.PENDING_REVIEW)
    return Post.objects.filter(readable_q(user) & shown)


def can_read_feed(user, feed_type, feed_id):
    return (
        feed_type == F.GATHERING_PLACE
        or _own_feeds(user).get(feed_type) == feed_id
        or scoped_places(user, MODERATOR_ROLES)[feed_type].filter(id=feed_id).exists()
    )


def can_post_to(user, feed_type, feed_id):
    if user.status not in CAN_INTERACT:
        return False
    own = dict(_own_feeds(user), **{F.GATHERING_PLACE: user.home_gathering_place_id})
    if own.get(feed_type) == feed_id:
        return True
    return scoped_places(user, EVENT_MANAGER_ROLES)[feed_type].filter(id=feed_id).exists()


def initial_post_status(user):
    """Limited users (friends, warned members) need review until they have attended an event (03-Roles)."""
    if user.status == User.Status.LIMITED and not user.check_ins.exists():
        return ContentStatus.PENDING_REVIEW
    return ContentStatus.VISIBLE


def moderated_comments(user):
    return Comment.objects.filter(post__in=Post.objects.filter(moderated_q(user)).values("id"))

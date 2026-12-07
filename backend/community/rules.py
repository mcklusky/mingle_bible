"""Who can read, write, announce in and moderate which feeds.
Feed types: gathering_place, ward, stake (match org scopes) and group (interest groups at a gathering place)."""
from django.db.models import Q

from accounts.models import User
from accounts.permissions import EVENT_MANAGER_ROLES, MODERATOR_ROLES, scoped_places

from .models import Comment, ContentStatus, Group, GroupMembership, Post

F = Post.Feed
ORG_FEEDS = (F.GATHERING_PLACE, F.WARD, F.STAKE)
CAN_INTERACT = (User.Status.ACTIVE, User.Status.LIMITED)


def _own_feeds(user):
    """{feed_type: id} of the ward/stake feeds the user belongs to (approved members only)."""
    if user.membership_type != User.Membership.MEMBER or user.status == User.Status.PENDING or not user.ward_id:
        return {}
    return {F.WARD: user.ward_id, F.STAKE: user.ward.stake_id}


def my_groups(user):
    return Group.objects.filter(is_active=True, memberships__user=user)


def managed_groups(user):
    """Groups the user can edit, manage members of and announce in: leaders of the group's
    gathering place, and the group's own admins (only while their account is active)."""
    q = Q(gathering_place__in=scoped_places(user, EVENT_MANAGER_ROLES)["gathering_place"])
    if user.status == User.Status.ACTIVE:
        q |= Q(memberships__user=user, memberships__role=GroupMembership.Role.ADMIN)
    return Group.objects.filter(q).distinct()


def moderated_groups(user):
    return Group.objects.filter(gathering_place__in=scoped_places(user, MODERATOR_ROLES)["gathering_place"])


def _feeds_q(places, groups):
    q = Q(feed_type=F.GROUP, feed_id__in=groups.values("id"))
    for feed in ORG_FEEDS:
        q |= Q(feed_type=feed, feed_id__in=places[feed].values("id"))
    return q


def moderated_q(user):
    """Posts in feeds the user moderates."""
    return _feeds_q(scoped_places(user, MODERATOR_ROLES), moderated_groups(user))


def announce_q(user):
    """Posts in feeds where the user may announce and pin (permission matrix: 'Pin announcements')."""
    return _feeds_q(scoped_places(user, EVENT_MANAGER_ROLES), managed_groups(user))


def readable_q(user):
    """Gathering place feeds are open to everyone signed up (like public events); the rest need belonging."""
    q = Q(feed_type=F.GATHERING_PLACE) | Q(feed_type=F.GROUP, feed_id__in=my_groups(user).values("id"))
    for feed, fid in _own_feeds(user).items():
        q |= Q(feed_type=feed, feed_id=fid)
    return q | moderated_q(user)


def visible_posts(user):
    shown = Q(status=ContentStatus.VISIBLE) | Q(author=user, status=ContentStatus.PENDING_REVIEW)
    return Post.objects.filter(readable_q(user) & shown)


def can_read_feed(user, feed_type, feed_id):
    if feed_type == F.GATHERING_PLACE:
        return True
    if feed_type == F.GROUP:
        return my_groups(user).filter(id=feed_id).exists() or moderated_groups(user).filter(id=feed_id).exists()
    return _own_feeds(user).get(feed_type) == feed_id or scoped_places(user, MODERATOR_ROLES)[feed_type].filter(id=feed_id).exists()


def can_announce(user, feed_type, feed_id):
    if feed_type == F.GROUP:
        return managed_groups(user).filter(id=feed_id, is_active=True).exists()
    return scoped_places(user, EVENT_MANAGER_ROLES)[feed_type].filter(id=feed_id).exists()


def can_post_to(user, feed_type, feed_id):
    if user.status not in CAN_INTERACT:
        return False
    if feed_type == F.GROUP:
        return my_groups(user).filter(id=feed_id).exists() or can_announce(user, feed_type, feed_id)
    own = dict(_own_feeds(user), **{F.GATHERING_PLACE: user.home_gathering_place_id})
    return own.get(feed_type) == feed_id or can_announce(user, feed_type, feed_id)


def initial_post_status(user):
    """Limited users (friends, warned members) need review until they have attended an event (03-Roles)."""
    if user.status == User.Status.LIMITED and not user.check_ins.exists():
        return ContentStatus.PENDING_REVIEW
    return ContentStatus.VISIBLE


def moderated_comments(user):
    return Comment.objects.filter(post__in=Post.objects.filter(moderated_q(user)).values("id"))

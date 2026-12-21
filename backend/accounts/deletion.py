import uuid

from django.db import transaction
from django.utils import timezone

from community.models import BirthdayWish, Comment, ContentStatus, GroupMembership, Post, PostImage
from events import rules as event_rules
from events.models import EventPhoto, Registration
from faith.models import Ancestor, FamilyHistoryLog
from learning.models import Submission
from growth.models import Buddy, BuddyVolunteer, Business, MentorProfile, Mentorship
from messaging.models import Block, Connection, Message, SuggestionDismissal

from .models import OTPCode, RoleAssignment, User


def delete_account(user):
    """
    Remove a user's personal data and content, keep the row so attendance and reports stay as anonymous counts.
    The phone is replaced so the same number can sign up again as a new account.
    """
    # Free seats first (each locks its event row) so waitlisted people move up.
    open_regs = Registration.objects.filter(user=user, status__in=Registration.ACTIVE, event__ends_at__gt=timezone.now())
    for event_id in open_regs.values_list("event_id", flat=True):
        event_rules.cancel_registration(event_id, user)

    with transaction.atomic():
        phone = user.phone
        files = [img.file for img in PostImage.objects.filter(post__author=user)]
        if user.photo:
            files.append(user.photo)
        files += [p.file for p in EventPhoto.objects.filter(author=user)]
        files += [x.file for x in Submission.objects.filter(user=user).exclude(file="")]
        PostImage.objects.filter(post__author=user).delete()
        EventPhoto.objects.filter(author=user).delete()
        Ancestor.objects.filter(user=user).delete()
        FamilyHistoryLog.objects.filter(user=user).delete()
        Submission.objects.filter(user=user).delete()
        (BirthdayWish.objects.filter(sender=user) | BirthdayWish.objects.filter(recipient=user)).delete()
        Post.objects.filter(author=user).update(status=ContentStatus.DELETED, text="", is_pinned=False)
        Comment.objects.filter(author=user).update(status=ContentStatus.DELETED, text="")
        GroupMembership.objects.filter(user=user).delete()
        Connection.objects.filter(requester=user).delete()
        Connection.objects.filter(addressee=user).delete()
        Block.objects.filter(blocker=user).delete()
        (SuggestionDismissal.objects.filter(user=user) | SuggestionDismissal.objects.filter(dismissed=user)).delete()
        Business.objects.filter(owner=user).delete()
        MentorProfile.objects.filter(user=user).delete()
        BuddyVolunteer.objects.filter(user=user).delete()
        (Buddy.objects.filter(newcomer=user) | Buddy.objects.filter(buddy=user)).delete()
        (Mentorship.objects.filter(mentor=user) | Mentorship.objects.filter(mentee=user)).delete()
        Message.objects.filter(sender=user).update(text="", hidden=True)
        RoleAssignment.objects.filter(user=user).delete()
        user.push_subscriptions.all().delete()
        user.notifications.all().delete()
        user.interests.clear()
        User.objects.filter(invited_by=user).update(invited_by=None)
        OTPCode.objects.filter(phone=phone).delete()

        user.phone = f"deleted-{uuid.uuid4().hex[:8]}"  # 16 chars, can't collide with E.164
        user.email = None
        user.first_name = user.last_name = user.display_name = user.bio = ""
        user.photo = None
        user.date_of_birth = None
        user.invited_by = None
        user.wants_to_learn_more = user.privacy_show_phone = user.celebrate_birthday = False
        user.qr_token = None
        user.status = User.Status.DELETED
        user.set_unusable_password()
        user.save()
        transaction.on_commit(lambda: [f.storage.delete(f.name) for f in files])

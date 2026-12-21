from django.db.models import F
from django.utils import timezone

from community.models import Comment, GroupMembership, Post, Reaction
from events.models import CheckIn, EventPhoto, Payment, Registration
from faith.models import Ancestor, FamilyHistoryLog, ServiceHours
from growth.models import Buddy, Business, MentorProfile, Mentorship
from messaging.models import Connection, Message
from learning.models import Attempt, Certificate, Enrollment, SessionAttendance, Submission
from moderation.models import Feedback, Report

from .models import MemberConversion, WardChange


def _rows(qs, *fields, **renamed):
    """values() rows; renamed maps an output key to a lookup, e.g. event_title="event__title"."""
    return list(qs.values(*fields, **{k: F(v) for k, v in renamed.items()}))


def export_data(user):
    """Everything we hold about the user (07-Safety §7). Leaves out the QR token and other people's personal data."""
    profile = {
        "phone": user.phone,
        "email": user.email,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "display_name": user.display_name,
        "bio": user.bio,
        "photo": user.photo.url if user.photo else None,
        "date_of_birth": user.date_of_birth,
        "terms_accepted_at": user.terms_accepted_at,
        "guidelines_accepted_at": user.guidelines_accepted_at,
        "membership_type": user.membership_type,
        "ward": user.ward.name if user.ward else None,
        "home_gathering_place": user.home_gathering_place.name if user.home_gathering_place else None,
        "status": user.status,
        "interests": list(user.interests.values_list("name", flat=True)),
        "privacy_show_phone": user.privacy_show_phone,
        "celebrate_birthday": user.celebrate_birthday,
        "sms_event_updates": user.sms_event_updates,
        "wants_to_learn_more": user.wants_to_learn_more,
        "joined_at": user.created_at,
    }
    posts = list(Post.objects.filter(author=user).prefetch_related("images").order_by("created_at"))
    return {
        "exported_at": timezone.now(),
        "profile": profile,
        "ward_change_requests": _rows(
            WardChange.objects.filter(user=user).order_by("created_at"),
            "status", "reason", "created_at", "decided_at",
            target_ward_name="target_ward__name", target_stake="target_ward__stake__name",
            target_gathering_place_name="target_gathering_place__name",
        ),
        "member_conversion_requests": _rows(
            MemberConversion.objects.filter(user=user).order_by("created_at"),
            "status", "reason", "created_at", "decided_at",
            target_ward_name="target_ward__name", target_stake="target_ward__stake__name",
            target_gathering_place_name="target_gathering_place__name",
        ),
        "registrations": _rows(Registration.objects.filter(user=user).order_by("created_at"),
                               "status", "created_at", event_title="event__title", event_starts_at="event__starts_at"),
        "check_ins": _rows(CheckIn.objects.filter(user=user).order_by("checked_in_at"),
                           "checked_in_at", "method", event_title="event__title"),
        "groups": _rows(GroupMembership.objects.filter(user=user), "role", "created_at", group_name="group__name"),
        "posts": [
            {"id": p.id, "feed_type": p.feed_type, "text": p.text, "status": p.status, "created_at": p.created_at,
             "images": [i.file.url for i in p.images.all()]}
            for p in posts
        ],
        "comments": _rows(Comment.objects.filter(author=user).order_by("created_at"), "post_id", "text", "status", "created_at"),
        "reactions": _rows(Reaction.objects.filter(user=user), "post_id", "type", "created_at"),
        "reports_filed": _rows(Report.objects.filter(reporter=user), "target_type", "reason", "text", "status", "created_at"),
        "feedback": _rows(Feedback.objects.filter(user=user), "message", "created_at"),
        "classes": _rows(Enrollment.objects.filter(user=user), "status", "created_at", "completed_at", course_title="course__title"),
        "class_attendance": _rows(SessionAttendance.objects.filter(user=user), "method", "created_at", course_title="session__course__title"),
        "assignment_submissions": _rows(Submission.objects.filter(user=user), "text", "link", "submitted_at", "score", "feedback",
                                        assignment_title="assignment__title"),
        "quiz_attempts": _rows(Attempt.objects.filter(user=user), "score", "passed", "created_at", quiz_title="quiz__title"),
        "connections": _rows(Connection.objects.filter(requester=user) | Connection.objects.filter(addressee=user),
                             "status", "created_at", requester_name="requester__display_name", addressee_name="addressee__display_name"),
        "messages_sent": _rows(Message.objects.filter(sender=user), "text", "created_at"),
        "service_hours": _rows(ServiceHours.objects.filter(user=user), "date", "hours", "description", "status"),
        "ancestors": _rows(Ancestor.objects.filter(user=user), "position", "name", "birth_year", "death_year", "place", "temple_done"),
        "family_history_log": _rows(FamilyHistoryLog.objects.filter(user=user), "date", "kind", "count", "note"),
        "event_photos": [{"event": p.event.title, "caption": p.text, "status": p.status, "file": p.file.url, "created_at": p.created_at}
                         for p in EventPhoto.objects.filter(author=user).select_related("event")],
        "businesses": _rows(Business.objects.filter(owner=user), "name", "category", "description", "location", "contact_phone", "website", "status"),
        "mentor_profile": _rows(MentorProfile.objects.filter(user=user), "topics", "bio", "available", "status"),
        "mentorships": _rows(Mentorship.objects.filter(mentor=user) | Mentorship.objects.filter(mentee=user), "topic", "message", "status", "created_at",
                             mentor_name="mentor__display_name", mentee_name="mentee__display_name"),
        "buddies": _rows(Buddy.objects.filter(newcomer=user) | Buddy.objects.filter(buddy=user), "created_at",
                         newcomer_name="newcomer__display_name", buddy_name="buddy__display_name"),
        "payments": _rows(Payment.objects.filter(registration__user=user), "amount", "method", "reference", "status", "created_at",
                          event_title="registration__event__title"),
        "certificates": _rows(Certificate.objects.filter(enrollment__user=user), "code", "created_at", course_title="enrollment__course__title"),
    }

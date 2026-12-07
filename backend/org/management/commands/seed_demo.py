"""Demo data for local development: one stake, wards, a gathering place, a leader, an event and groups."""

from datetime import date, timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from accounts.models import Interest, RoleAssignment, User
from community.models import Group
from events.models import Event, Registration
from org.models import Country, GatheringPlace, Region, Stake, Ward

LEADER_PHONE = "+233200000001"


class Command(BaseCommand):
    help = "Create demo data (DEBUG only). Safe to run twice."

    def handle(self, *args, **opts):
        if not settings.DEBUG:
            raise CommandError("seed_demo only runs with DEBUG on.")
        gh, _ = Country.objects.get_or_create(code="GH", defaults={"name": "Ghana"})
        region, _ = Region.objects.get_or_create(country=gh, name="Greater Accra")
        stake, _ = Stake.objects.get_or_create(region=region, name="Accra Ghana Christiansborg Stake")
        osu, _ = Ward.objects.get_or_create(stake=stake, name="Osu")
        Ward.objects.get_or_create(stake=stake, name="Labadi")
        gp, _ = GatheringPlace.objects.get_or_create(name="Christiansborg Gathering Place", defaults={"address": "Osu, Accra"})
        gp.stakes.add(stake)
        for name in ["Choir", "Football", "Mission prep", "Family history", "Careers"]:
            Interest.objects.get_or_create(name=name)

        leader, created = User.objects.get_or_create(phone=LEADER_PHONE, defaults=dict(
            email="ama@example.com", first_name="Ama", last_name="Mensah", display_name="Ama Mensah", status=User.Status.ACTIVE,
            membership_type="member", ward=osu, home_gathering_place=gp, date_of_birth=date(1998, 4, 2),
            terms_accepted_at=timezone.now(),
        ))
        RoleAssignment.objects.get_or_create(user=leader, role="gp_admin", scope_type="gathering_place", scope_id=gp.id)
        RoleAssignment.objects.get_or_create(user=leader, role="stake_leader", scope_type="stake", scope_id=stake.id)
        # Someone waiting for approval, and a member to register and check in.
        User.objects.get_or_create(phone="+233200000002", defaults=dict(
            email="kofi@example.com", first_name="Kofi", last_name="Owusu", display_name="Kofi Owusu", status=User.Status.PENDING,
            membership_type="member", ward=osu, home_gathering_place=gp, date_of_birth=date(2000, 1, 9),
            terms_accepted_at=timezone.now(),
        ))
        member, _ = User.objects.get_or_create(phone="+233200000003", defaults=dict(
            email="esi@example.com", first_name="Esi", last_name="Boateng", display_name="Esi Boateng", status=User.Status.ACTIVE,
            membership_type="member", ward=osu, home_gathering_place=gp, date_of_birth=date(1999, 7, 21),
            terms_accepted_at=timezone.now(),
        ))

        start = (timezone.now() + timedelta(days=5)).replace(hour=16, minute=0, second=0, microsecond=0)
        Event.objects.get_or_create(title="YSA Games Night", gathering_place=gp, defaults=dict(
            description="Board games, snacks and new friends.", audience_scope="stake", audience_scope_id=stake.id,
            starts_at=start, ends_at=start + timedelta(hours=3), venue_name="Gathering place hall", capacity=40,
            status=Event.Status.PUBLISHED, created_by=leader, cost_text="Free",
        ))
        soon = timezone.now() + timedelta(minutes=30)  # check-in is open now, for trying the scanner
        tonight, _ = Event.objects.get_or_create(title="Devotional tonight", gathering_place=gp, defaults=dict(
            description="Short devotional and refreshments.", audience_scope="gathering_place", audience_scope_id=gp.id,
            starts_at=soon, ends_at=soon + timedelta(hours=2), status=Event.Status.PUBLISHED, created_by=leader,
        ))
        for title, kind, days, extra in [
            ("Beach clean-up at Labadi", Event.Kind.SERVICE, 5, {"description": "Gloves and bags provided. Log your hours after."}),
            ("Accra Temple trip", Event.Kind.TEMPLE_TRIP, 12, {"description": "Bring your recommend. Bus seats are limited.", "capacity": 30,
                                                             "pickup_points": ["Osu gathering place", "Labadi junction", "Circle"],
                                                             "price": "30.00", "cost_text": "GH₵ 30 for the bus", "momo_number": "0244000000", "momo_name": "Christiansborg YSA"}),
        ]:
            at = start + timedelta(days=days)
            Event.objects.get_or_create(title=title, gathering_place=gp, defaults=dict(
                kind=kind, audience_scope="stake", audience_scope_id=stake.id, starts_at=at, ends_at=at + timedelta(hours=4),
                venue_name="See details", status=Event.Status.PUBLISHED, created_by=leader, **extra,
            ))
        Registration.objects.get_or_create(event=tonight, user=member, defaults={"status": Registration.Status.CONFIRMED})
        for name, about in [("Choir", "Sing with us on Sundays."), ("Football", "Saturday morning games.")]:
            Group.objects.get_or_create(gathering_place=gp, name=name, defaults={"description": about, "created_by": leader})

        from learning.models import ClassSession, Course, Enrollment, Lesson, Question, Quiz

        course, made = Course.objects.get_or_create(gathering_place=gp, title="Institute: Book of Mormon", defaults=dict(
            category=Course.Category.INSTITUTE, teacher=leader, schedule="Tuesdays, 6–7:30 pm", venue="Room 2",
            description="Weekly institute class for YSA.", is_published=True, created_by=leader))
        if made:
            for i, (title, refs) in enumerate([("A choice seer", "1 Nephi 1–3"), ("The tree of life", "1 Nephi 8, 11")]):
                lesson = Lesson.objects.create(course=course, title=title, scriptures=refs, order=i, created_by=leader,
                                               content="Read the chapters before class and bring one question.")
                ClassSession.objects.create(course=course, lesson=lesson, teacher=leader, starts_at=timezone.now() + timedelta(days=2 + 7 * i))
            quiz = Quiz.objects.create(course=course, title="Week 1 check", pass_mark=50, is_published=True)
            Question.objects.create(quiz=quiz, text="Who wrote 1 Nephi?", choices=["Nephi", "Alma", "Mormon"], answer=0)
            Question.objects.create(quiz=quiz, text="Where did Lehi's family start?", choices=["Zarahemla", "Jerusalem"], answer=1, order=1)
        Enrollment.objects.get_or_create(course=course, user=member, defaults={"status": Enrollment.Status.ENROLLED})

        from messaging.models import Connection

        from growth.models import Business, MentorProfile, Opportunity
        Opportunity.objects.get_or_create(title="Graduate trainee programme", gathering_place=gp, defaults=dict(
            kind="job", organisation="Accra logistics firm", description="12-month rotation for recent graduates. Apply with CV.",
            location="Tema", created_by=leader))
        MentorProfile.objects.get_or_create(user=leader, defaults=dict(
            topics="Careers, Mission prep, Study", bio="Stake YSA leader and accountant.", gathering_place=gp, status="approved"))
        Business.objects.get_or_create(owner=member, name="Ama's Kitchen", defaults=dict(
            category="Catering", description="Jollof and waakye for YSA events.", gathering_place=gp, status="approved"))
        from community.models import Post
        from growth.models import BuddyVolunteer
        for topic, title, text in [
            ("study", "This week: Ether 6–11", "What does the brother of Jared's faith teach us about asking the Lord for help?"),
            ("spotlight", "Meet Ama from Osu ward", "Ama runs a catering business and loves choir. Say hi at the next activity!"),
            ("devotional", "Small and simple things", "Alma 37:6. What small thing could you do this week?"),
        ]:
            Post.objects.get_or_create(title=title, feed_type="gathering_place", feed_id=gp.id, defaults=dict(author=leader, topic=topic, text=text))
        BuddyVolunteer.objects.get_or_create(user=member)
        from events.models import AgendaItem
        RoleAssignment.objects.get_or_create(user=leader, role="regional_leader", scope_type="region", scope_id=region.id)
        conf_at = start + timedelta(days=20)
        conf, made = Event.objects.get_or_create(title="Greater Accra YSA Conference", gathering_place=gp, defaults=dict(
            kind="conference", audience_scope="region", audience_scope_id=region.id, starts_at=conf_at,
            ends_at=conf_at + timedelta(days=1, hours=8), venue_name="Stake centre", status=Event.Status.PUBLISHED,
            created_by=leader, capacity=300, description="Two days of workshops, service and a dance."))
        if made:
            AgendaItem.objects.bulk_create([
                AgendaItem(event=conf, starts_at=conf_at, title="Registration and breakfast", room="Foyer"),
                AgendaItem(event=conf, starts_at=conf_at + timedelta(hours=1), ends_at=conf_at + timedelta(hours=2), title="Opening session", speaker="Stake presidency", room="Chapel"),
                AgendaItem(event=conf, starts_at=conf_at + timedelta(days=1, hours=6), title="YSA dance", room="Cultural hall"),
            ])
        Connection.objects.get_or_create(requester=leader, addressee=member, defaults={"status": Connection.Status.ACCEPTED})

        self.stdout.write(self.style.SUCCESS(f"Demo data ready. Leader login: {LEADER_PHONE}, member: +233200000003 (code is printed in the server log)."))

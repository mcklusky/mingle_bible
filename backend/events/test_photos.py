import shutil
import tempfile
from datetime import timedelta

from django.test import override_settings

from accounts.models import RoleAssignment
from community.tests import jpeg
from moderation.models import Report
from notifications.models import Notification

from .models import CheckIn, EventPhoto, Registration
from .tests import EventFixture

Role, Scope = RoleAssignment.Role, RoleAssignment.Scope


class EventPhotoTests(EventFixture):
    def setUp(self):
        super().setUp()
        self.media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.media, ignore_errors=True)
        override = override_settings(MEDIA_ROOT=self.media)
        override.enable()
        self.addCleanup(override.disable)
        self.ev = self.event(starts_at=self.now - timedelta(hours=2), ends_at=self.now - timedelta(hours=1))
        reg = Registration.objects.create(event=self.ev, user=self.m_a1, status="confirmed")
        CheckIn.objects.create(event=self.ev, user=self.m_a1, registration=reg, method="qr", checked_in_at=self.ev.starts_at)
        self.url = f"/api/events/{self.ev.id}/photos/"

    def upload(self, user, url=None, **extra):
        return self.client_for(user).post(url or self.url, {"file": jpeg(), **extra}, format="multipart")

    def test_who_can_upload_and_see(self):
        r = self.upload(self.m_a1, text=" Games night! ")
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["text"], "Games night!")
        self.assertTrue(r.json()["url"].endswith(".webp"))
        self.assertEqual(self.upload(self.m_a2).status_code, 403)  # can see the event, wasn't checked in
        self.assertEqual(self.upload(self.national).status_code, 201)  # organiser
        later = self.event(title="Next week")
        self.assertEqual(self.upload(self.national, f"/api/events/{later.id}/photos/").status_code, 403)  # not started
        seen = self.client_for(self.m_a2).get(self.url).json()
        self.assertEqual((len(seen["photos"]), seen["can_upload"]), (2, False))
        self.assertTrue(self.client_for(self.m_a1).get(self.url).json()["can_upload"])
        ward_event = self.event(audience="ward", scope_id=self.a1.id, title="Osu only")
        self.assertEqual(self.client_for(self.m_b1).get(f"/api/events/{ward_event.id}/photos/").status_code, 404)

    def test_limit_and_delete_rights(self):
        for _ in range(EventPhoto.MAX_PER_PERSON):
            EventPhoto.objects.create(event=self.ev, author=self.m_a1, file=jpeg())
        self.assertEqual(self.upload(self.m_a1).status_code, 400)
        photo = EventPhoto.objects.filter(author=self.m_a1).first()
        self.assertEqual(self.client_for(self.m_a2).delete(f"{self.url}{photo.id}/").status_code, 404)
        self.assertEqual(self.client_for(self.national).delete(f"{self.url}{photo.id}/").status_code, 204)  # organiser
        mine = EventPhoto.objects.filter(author=self.m_a1).first()
        self.assertEqual(self.client_for(self.m_a1).delete(f"{self.url}{mine.id}/").status_code, 204)

    def test_report_hide_and_notify(self):
        photo_id = self.upload(self.m_a1).json()["id"]
        r = self.client_for(self.m_a2).post("/api/reports/", {"target_type": "photo", "target_id": photo_id, "reason": "inappropriate"}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        moderator = self.leader("+233200000030", Role.MODERATOR, Scope.GATHERING_PLACE, self.gp.id)
        moderator.membership_type = "member"
        moderator.save()
        r = self.client_for(moderator).get("/api/moderation/queue/")
        self.assertEqual(r.status_code, 200, r.content)
        queue = r.json()["reports"]
        self.assertEqual([q["target"]["id"] for q in queue], [photo_id])
        self.assertTrue(queue[0]["target"]["image"].endswith(".webp"))
        self.assertEqual(self.client_for(self.m_b1).get("/api/moderation/queue/").json()["reports"], [])
        r = self.client_for(moderator).post(f"/api/moderation/photo/{photo_id}/", {"action": "hide", "reason": "Not suitable"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(self.client_for(self.m_a2).get(self.url).json()["photos"], [])
        hidden = Notification.objects.get(user=self.m_a1, type="content_hidden")
        self.assertEqual((hidden.title, hidden.link), ("Your photo was hidden", "/guidelines"))
        self.assertTrue(Notification.objects.filter(user=self.m_a2, type="report_outcome", link=f"/events/{self.ev.id}").exists())
        self.assertEqual(Report.objects.get().status, "actioned")

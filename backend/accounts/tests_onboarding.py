import shutil
import tempfile
from datetime import date
from io import BytesIO

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from moderation.models import AuditLog
from org.models import Country, GatheringPlace, Region, Stake, Ward

from .models import MemberApproval, RoleAssignment, User
from .serializers import is_adult, mask_phone

Role, Scope = RoleAssignment.Role, RoleAssignment.Scope


class OrgFixture(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.gh = Country.objects.create(name="Ghana", code="GH")
        region = Region.objects.create(country=cls.gh, name="Greater Accra")
        cls.stake_a = Stake.objects.create(region=region, name="Christiansborg")
        cls.stake_b = Stake.objects.create(region=region, name="Tema")
        cls.a1 = Ward.objects.create(stake=cls.stake_a, name="Osu")
        cls.a2 = Ward.objects.create(stake=cls.stake_a, name="Labadi")
        cls.b1 = Ward.objects.create(stake=cls.stake_b, name="Community 1")
        cls.gp = GatheringPlace.objects.create(name="Christiansborg Gathering Place")
        cls.gp.stakes.add(cls.stake_a)

    def client_for(self, user):
        c = APIClient()
        c.force_authenticate(user)
        return c

    def leader(self, phone, role, scope_type, scope_id, status=User.Status.ACTIVE):
        u = User.objects.create_user(phone, status=status)
        RoleAssignment.objects.create(user=u, role=role, scope_type=scope_type, scope_id=scope_id)
        return u

    def pending_member(self, phone, ward):
        return User.objects.create_user(
            phone, membership_type="member", ward=ward, home_gathering_place=self.gp, status=User.Status.PENDING
        )


class OnboardingTests(OrgFixture):
    def setUp(self):
        self.user = User.objects.create_user("+233240000001")
        self.c = self.client_for(self.user)

    def payload(self, **kw):
        data = {
            "date_of_birth": "2000-05-01", "accept_terms": True, "accept_guidelines": True, "membership_type": "member",
            "ward": str(self.a1.id), "home_gathering_place": str(self.gp.id), "first_name": " Ama ",
            "calling": "ysa_rep", "gender": "female",
        }
        data.update(kw)
        return {k: v for k, v in data.items() if v is not None}

    def test_is_adult_edges(self):
        self.assertTrue(is_adult(date(2008, 12, 7), date(2026, 12, 7)))
        self.assertFalse(is_adult(date(2008, 12, 8), date(2026, 12, 7)))
        self.assertTrue(is_adult(date(2008, 2, 29), date(2026, 3, 1)))

    def test_member_with_confirmed_email_is_active_at_once(self):
        self.user.email = "ama@example.com"  # set only by verified sign-in or the two-code email change
        self.user.save()
        r = self.c.post("/api/onboarding/", self.payload(), format="json")
        self.assertEqual(r.json()["status"], "active")

    def test_member_goes_pending(self):
        r = self.c.post("/api/onboarding/", self.payload(), format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.user.refresh_from_db()
        self.assertEqual(self.user.status, "pending")
        self.assertEqual(self.user.ward, self.a1)
        self.assertEqual(self.user.display_name, "Ama")
        self.assertIsNotNone(self.user.terms_accepted_at)
        self.assertEqual(self.user.guidelines_accepted_at, self.user.terms_accepted_at)
        self.assertTrue(r.json()["onboarded"])

    def test_calling_saved_for_members_and_required(self):
        r = self.c.post("/api/onboarding/", self.payload(calling=None), format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("calling", r.json())
        r = self.c.post("/api/onboarding/", self.payload(calling="none"), format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["calling"], "none")
        r = self.c.patch("/api/me/", {"calling": "bishop"}, format="json")
        self.assertEqual(r.json()["calling"], "bishop")
        self.assertEqual(self.c.patch("/api/me/", {"calling": "pope"}, format="json").status_code, 400)

    def test_gender_required_saved_and_editable(self):
        self.assertEqual(self.c.post("/api/onboarding/", self.payload(gender=None), format="json").status_code, 400)
        self.assertEqual(self.c.post("/api/onboarding/", self.payload(gender="other"), format="json").status_code, 400)
        r = self.c.post("/api/onboarding/", self.payload(), format="json")
        self.assertEqual(r.json()["gender"], "female")
        self.assertEqual(self.c.patch("/api/me/", {"gender": "male"}, format="json").json()["gender"], "male")

    def test_theme_saved_to_account(self):
        self.c.post("/api/onboarding/", self.payload(), format="json")
        self.assertEqual(self.c.get("/api/me/").json()["theme"], "")
        self.assertEqual(self.c.patch("/api/me/", {"theme": "dark"}, format="json").json()["theme"], "dark")
        self.assertEqual(self.c.patch("/api/me/", {"theme": "purple"}, format="json").status_code, 400)

    def test_sounds_saved_to_account_and_merged(self):
        self.c.post("/api/onboarding/", self.payload(), format="json")
        self.assertEqual(self.c.get("/api/me/").json()["sounds"], {})
        self.c.patch("/api/me/", {"sounds": {"ringtone": "chime"}}, format="json")
        r = self.c.patch("/api/me/", {"sounds": {"posttone": "pop"}}, format="json")
        self.assertEqual(r.json()["sounds"], {"ringtone": "chime", "posttone": "pop"})
        for bad in ({"hack": "x"}, {"ringtone": "<script>"}, ["ringtone"]):
            self.assertEqual(self.c.patch("/api/me/", {"sounds": bad}, format="json").status_code, 400)

    def test_friends_have_no_calling(self):
        body = self.payload(membership_type="friend", ward=None, calling="bishop")
        r = self.c.post("/api/onboarding/", body, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["calling"], "")
        self.assertEqual(self.c.patch("/api/me/", {"calling": "bishop"}, format="json").status_code, 400)

    def test_calling_list(self):
        groups = self.c.get("/api/callings/").json()
        self.assertEqual(groups[0]["items"][0], {"id": "none", "name": "No calling right now"})

    def test_member_adds_a_missing_ward(self):
        body = self.payload(ward=None, stake=str(self.stake_a.id), new_ward_name="  Burma   Hills ", new_ward_type="branch")
        r = self.c.post("/api/onboarding/", body, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.user.refresh_from_db()
        ward = self.user.ward
        self.assertEqual((ward.name, ward.type, ward.stake, ward.is_active), ("Burma Hills", "branch", self.stake_a, True))
        self.assertTrue(AuditLog.objects.filter(action="ward_added_by_member", object_id=ward.id).exists())
        self.assertEqual(self.user.status, "pending")  # a leader still approves them

    def test_typed_ward_that_exists_is_reused(self):
        body = self.payload(ward=None, stake=str(self.stake_a.id), new_ward_name="osu")
        r = self.c.post("/api/onboarding/", body, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.user.refresh_from_db()
        self.assertEqual(self.user.ward, self.a1)
        self.assertEqual(self.stake_a.wards.count(), 2)  # no duplicate

    def test_missing_ward_needs_stake_and_a_real_name(self):
        for field, extra in {"stake": {"new_ward_name": "Burma Hills"},
                             "new_ward_name": {"stake": str(self.stake_a.id), "new_ward_name": "x"}}.items():
            r = self.c.post("/api/onboarding/", self.payload(ward=None, **extra), format="json")
            self.assertEqual(r.status_code, 400, field)
            self.assertIn(field, r.json())
        self.assertFalse(Ward.objects.filter(name="Burma Hills").exists())

    def test_friend_gets_limited_and_no_ward(self):
        r = self.c.post("/api/onboarding/", self.payload(membership_type="friend", wants_to_learn_more=True), format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.user.refresh_from_db()
        self.assertEqual((self.user.status, self.user.ward, self.user.wants_to_learn_more), ("limited", None, True))

    def test_validation_errors(self):
        today = timezone.localdate()
        minor = today.replace(year=today.year - 17).isoformat()
        cases = {
            "date_of_birth": self.payload(date_of_birth=minor),
            "accept_terms": self.payload(accept_terms=False),
            "accept_guidelines": self.payload(accept_guidelines=False),
            "ward": self.payload(ward=None),
            "invite_code": self.payload(invite_code=str(self.user.id)),
        }
        for field, data in cases.items():
            r = self.c.post("/api/onboarding/", data, format="json")
            self.assertEqual(r.status_code, 400, field)
            self.assertIn(field, r.json(), field)
        self.user.refresh_from_db()
        self.assertEqual(self.user.membership_type, "")

    def test_invite_code_sets_inviter(self):
        inviter = User.objects.create_user("+233240000099", status=User.Status.ACTIVE)
        r = self.c.post("/api/onboarding/", self.payload(invite_code=str(inviter.id)), format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.user.refresh_from_db()
        self.assertEqual(self.user.invited_by, inviter)

    def test_cannot_onboard_twice(self):
        self.c.post("/api/onboarding/", self.payload(), format="json")
        r = self.c.post("/api/onboarding/", self.payload(membership_type="friend"), format="json")
        self.assertEqual(r.status_code, 409)

    def test_profile_patch_cannot_change_status_or_ward(self):
        self.c.post("/api/onboarding/", self.payload(), format="json")
        r = self.c.patch("/api/me/", {"bio": "Hi", "status": "active", "ward": str(self.b1.id)}, format="json")
        self.assertEqual(r.status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual((self.user.bio, self.user.status, self.user.ward), ("Hi", "pending", self.a1))
        self.assertEqual(self.c.patch("/api/me/", {"wants_to_learn_more": True}, format="json").status_code, 400)
        self.assertEqual(self.c.patch("/api/me/", {"bio": "x" * 301}, format="json").status_code, 400)

    def test_ward_picker(self):
        self.assertEqual(self.c.get("/api/org/wards/").status_code, 400)
        self.assertEqual(self.c.get("/api/org/wards/?stake=nope").status_code, 400)
        names = [w["name"] for w in self.c.get(f"/api/org/wards/?stake={self.stake_a.id}").json()]
        self.assertEqual(names, ["Labadi", "Osu"])


class ApprovalTests(OrgFixture):
    def setUp(self):
        self.m_a1 = self.pending_member("+233240000011", self.a1)
        self.m_a2 = self.pending_member("+233240000012", self.a2)
        self.m_b1 = self.pending_member("+233240000013", self.b1)

    def queue(self, leader):
        return {u["id"] for u in self.client_for(leader).get("/api/approvals/").json()}

    def test_scopes(self):
        ward_rep = self.leader("+233200000001", Role.WARD_REP, Scope.WARD, self.a1.id)
        stake_leader = self.leader("+233200000002", Role.STAKE_LEADER, Scope.STAKE, self.stake_a.id)
        national = self.leader("+233200000003", Role.NATIONAL_ADMIN, Scope.COUNTRY, self.gh.id)
        mis_scoped = self.leader("+233200000004", Role.WARD_REP, Scope.STAKE, self.stake_a.id)
        pending_rep = self.leader("+233200000005", Role.WARD_REP, Scope.WARD, self.a1.id, status=User.Status.PENDING)
        nobody = User.objects.create_user("+233200000006", status=User.Status.ACTIVE)
        ids = lambda *us: {str(u.id) for u in us}  # noqa: E731
        self.assertEqual(self.queue(ward_rep), ids(self.m_a1))
        self.assertEqual(self.queue(stake_leader), ids(self.m_a1, self.m_a2))
        self.assertEqual(self.queue(national), ids(self.m_a1, self.m_a2, self.m_b1))
        for u in (mis_scoped, pending_rep, nobody):
            self.assertEqual(self.queue(u), set())

    def test_queue_masks_phone(self):
        rep = self.leader("+233200000001", Role.WARD_REP, Scope.WARD, self.a1.id)
        row = self.client_for(rep).get("/api/approvals/").json()[0]
        self.assertEqual(row["phone"], mask_phone("+233240000011"))
        self.assertNotIn("240000011", row["phone"])

    def test_approve(self):
        rep = self.leader("+233200000001", Role.WARD_REP, Scope.WARD, self.a1.id)
        r = self.client_for(rep).post(f"/api/approvals/{self.m_a1.id}/", {"decision": "approved"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.m_a1.refresh_from_db()
        self.assertEqual(self.m_a1.status, "active")
        self.assertTrue(MemberApproval.objects.filter(user=self.m_a1, reviewer=rep, decision="approved").exists())
        log = AuditLog.objects.get()
        self.assertEqual((log.actor, log.action, log.object_id), (rep, "member_approved", self.m_a1.id))
        # already decided: no longer in the queue
        again = self.client_for(rep).post(f"/api/approvals/{self.m_a1.id}/", {"decision": "approved"}, format="json")
        self.assertEqual(again.status_code, 404)

    def test_out_of_scope_is_404(self):
        rep = self.leader("+233200000001", Role.WARD_REP, Scope.WARD, self.a1.id)
        r = self.client_for(rep).post(f"/api/approvals/{self.m_b1.id}/", {"decision": "approved"}, format="json")
        self.assertEqual(r.status_code, 404)
        self.m_b1.refresh_from_db()
        self.assertEqual(self.m_b1.status, "pending")

    def test_reject_needs_reason_and_is_shown_to_user(self):
        rep = self.leader("+233200000001", Role.WARD_REP, Scope.WARD, self.a1.id)
        c = self.client_for(rep)
        self.assertEqual(c.post(f"/api/approvals/{self.m_a1.id}/", {"decision": "rejected"}, format="json").status_code, 400)
        r = c.post(f"/api/approvals/{self.m_a1.id}/", {"decision": "rejected", "reason": "Wrong ward"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.queue(rep), set())
        me = self.client_for(self.m_a1).get("/api/me/").json()
        self.assertEqual((me["status"], me["approval"]["decision"], me["approval"]["reason"]), ("pending", "rejected", "Wrong ward"))
        self.assertEqual(me["stake"], str(self.stake_a.id))
        c = self.client_for(self.m_a1)
        self.assertEqual(c.patch("/api/me/", {"language": "tw"}, format="json").json()["language"], "tw")
        self.assertEqual(c.patch("/api/me/", {"language": "fr"}, format="json").status_code, 400)


class PhotoTests(OrgFixture):
    def setUp(self):
        self.media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.media, ignore_errors=True)
        self.user = User.objects.create_user("+233240000001")

    def jpeg_with_exif(self):
        img = Image.new("RGB", (1200, 800), "navy")
        exif = Image.Exif()
        exif[0x010F] = "PhoneMaker"  # Make
        exif[0x8825] = {2: (5.0, 33.0, 0.0)}  # GPS latitude
        buf = BytesIO()
        img.save(buf, "JPEG", exif=exif)
        return SimpleUploadedFile("me.jpg", buf.getvalue(), content_type="image/jpeg")

    def test_photo_is_resized_webp_without_exif(self):
        with override_settings(MEDIA_ROOT=self.media):
            r = self.client_for(self.user).put("/api/me/photo/", {"photo": self.jpeg_with_exif()}, format="multipart")
            self.assertEqual(r.status_code, 200, r.content)
            self.user.refresh_from_db()
            with Image.open(self.user.photo.path) as saved:
                self.assertEqual(saved.format, "WEBP")
                self.assertLessEqual(max(saved.size), 512)
                self.assertEqual(len(saved.getexif()), 0)

    def test_rejects_non_image(self):
        bad = SimpleUploadedFile("x.jpg", b"not an image", content_type="image/jpeg")
        r = self.client_for(self.user).put("/api/me/photo/", {"photo": bad}, format="multipart")
        self.assertEqual(r.status_code, 400)

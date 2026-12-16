"""The restyled admin (decision 065): every page still renders, and the dashboard and sidebar respect permissions."""
from django.contrib import admin
from django.contrib.auth.models import Permission
from django.urls import reverse

from accounts.models import User
from common.admin_base import STATUS_COLOURS, status_badge
from accounts.tests_onboarding import OrgFixture


class AdminUITests(OrgFixture):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.boss = User.objects.create_superuser(phone="+233200000001", password="pw-for-tests")
        cls.waiting = User.objects.create(phone="+233200000002", first_name="Ama", status=User.Status.PENDING)

    def test_every_admin_page_renders(self):
        self.client.force_login(self.boss)
        request = self._request()
        for model, model_admin in admin.site._registry.items():
            name = f"admin:{model._meta.app_label}_{model._meta.model_name}"
            with self.subTest(model=model._meta.label):
                self.assertEqual(self.client.get(reverse(f"{name}_changelist")).status_code, 200)
                if model_admin.search_fields:
                    self.assertEqual(self.client.get(reverse(f"{name}_changelist"), {"q": "a"}).status_code, 200)
                if model_admin.has_add_permission(request):
                    self.assertEqual(self.client.get(reverse(f"{name}_add")).status_code, 200)
                obj = model._default_manager.first()
                if obj is not None:
                    self.assertEqual(self.client.get(reverse(f"{name}_change", args=[obj.pk])).status_code, 200)

    def test_dashboard_shows_real_queue_counts(self):
        self.client.force_login(self.boss)
        r = self.client.get(reverse("admin:index"))
        self.assertEqual(r.status_code, 200)
        self.assertContains(r, "Needs attention")
        members = next(q for q in r.context["queues"] if q["title"] == "Members")
        self.assertEqual(members["count"], 1)  # the one pending member
        self.assertContains(r, "mingle-admin.css")

    def test_status_columns_show_as_badges(self):
        user_admin = admin.site._registry[User]
        self.assertIn(status_badge, user_admin.get_list_display(None))
        self.assertNotIn("status", user_admin.get_list_display(None))
        self.assertEqual(status_badge(self.waiting), ("pending", "Pending"))
        self.assertEqual(STATUS_COLOURS["pending"], "warning")

    def test_login_page_lands_on_dashboard(self):
        r = self.client.post(reverse("admin:login"), {"username": "+233200000001", "password": "pw-for-tests"})
        self.assertRedirects(r, reverse("admin:index"))

    def test_limited_staff_only_see_what_they_may_view(self):
        staff = User.objects.create(phone="+233200000003", is_staff=True, status=User.Status.ACTIVE)
        staff.user_permissions.add(Permission.objects.get(codename="view_event"))
        self.client.force_login(staff)
        r = self.client.get(reverse("admin:index"))
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.context["queues"], [])
        self.assertEqual(r.context["recent_members"], [])
        self.assertNotContains(r, reverse("admin:accounts_user_changelist"))
        self.assertContains(r, reverse("admin:events_event_changelist"))

    def _request(self):
        request = self.client.get(reverse("admin:index")).wsgi_request
        request.user = self.boss
        return request


class RolePickerTests(OrgFixture):
    def test_place_picker_sets_scope(self):
        from org.models import Country, GatheringPlace

        from .admin import RoleAssignmentForm

        gp = GatheringPlace.objects.create(name="Christiansborg")
        user = User.objects.create_user("+233241000555")
        form = RoleAssignmentForm(data={"user": user.pk, "role": "gp_admin", "place": f"gathering_place:{gp.pk}", "active": True})
        self.assertTrue(form.is_valid(), form.errors)
        role = form.save()
        self.assertEqual((role.scope_type, str(role.scope_id)), ("gathering_place", str(gp.pk)))
        self.assertEqual(RoleAssignmentForm(instance=role).initial["place"], f"gathering_place:{gp.pk}")
        bad = RoleAssignmentForm(data={"user": user.pk, "role": "gp_admin", "place": "not-a-place", "active": True})
        self.assertFalse(bad.is_valid())
        self.assertTrue(any(c[0] == "Countries" for c in RoleAssignmentForm().fields["place"].choices) or not Country.objects.exists())

from accounts.models import User
from events.tests import EventFixture
from moderation.models import AuditLog
from notifications.models import Notification

S = User.Status


class UserActionTests(EventFixture):
    def act(self, actor, target, action, reason="Rude comments"):
        return self.client_for(actor).post(f"/api/moderation/users/{target.id}/", {"action": action, "reason": reason}, format="json")

    def status_of(self, user):
        user.refresh_from_db()
        return user.status

    def test_warn_then_reinstate(self):
        r = self.act(self.gp_admin, self.m_a1, "warn")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(self.status_of(self.m_a1), S.LIMITED)
        n = Notification.objects.get(user=self.m_a1, type="account")
        self.assertEqual(n.body, "Rude comments")
        self.assertTrue(AuditLog.objects.filter(action="user_warn", object_id=self.m_a1.id, actor=self.gp_admin).exists())
        self.assertEqual(self.act(self.gp_admin, self.m_a1, "reinstate", "").status_code, 200)
        self.assertEqual(self.status_of(self.m_a1), S.ACTIVE)

    def test_only_suspenders_suspend_and_lift(self):
        self.assertEqual(self.act(self.gp_admin, self.m_a1, "suspend").status_code, 403)
        self.assertEqual(self.status_of(self.m_a1), S.ACTIVE)
        self.assertEqual(self.act(self.stake_leader, self.m_a1, "suspend").status_code, 200)
        self.assertEqual(self.status_of(self.m_a1), S.SUSPENDED)
        self.assertEqual(self.act(self.gp_admin, self.m_a1, "reinstate").status_code, 403)
        self.assertEqual(self.act(self.stake_leader, self.m_a1, "reinstate").status_code, 200)
        self.assertEqual(self.status_of(self.m_a1), S.ACTIVE)

    def test_reason_required(self):
        self.assertEqual(self.act(self.gp_admin, self.m_a1, "warn", " ").status_code, 400)
        self.assertEqual(self.status_of(self.m_a1), S.ACTIVE)

    def test_scope_and_leaders_protected(self):
        outsider = User.objects.create_user("+233240000099", membership_type="member", ward=self.b1, status=S.ACTIVE)
        self.assertEqual(self.act(self.gp_admin, outsider, "warn").status_code, 404)
        self.assertEqual(self.act(self.rep_a1, self.m_a1, "warn").status_code, 404)  # ward reps can't moderate
        self.assertEqual(self.act(self.stake_leader, self.gp_admin, "suspend").status_code, 404)
        self.assertEqual(self.act(self.national, self.national, "warn").status_code, 404)
        self.assertEqual(self.act(self.national, outsider, "warn").status_code, 200)

    def test_friend_states(self):
        self.assertEqual(self.act(self.gp_admin, self.friend, "reinstate").status_code, 409)  # already normal
        self.assertEqual(self.act(self.stake_leader, self.friend, "suspend").status_code, 200)
        self.assertEqual(self.act(self.stake_leader, self.friend, "reinstate").status_code, 200)
        self.assertEqual(self.status_of(self.friend), S.LIMITED)

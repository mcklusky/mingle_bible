from decimal import Decimal

from moderation.models import AuditLog
from notifications.models import Notification

from .models import Payment, Registration
from .tests import EventFixture


class PaymentTests(EventFixture):
    def test_momo_reference_then_leader_confirms(self):
        ev = self.event(price=Decimal("50.00"), momo_number="0244000000", momo_name="Osu YSA")
        c = self.client_for(self.m_a1)
        self.assertEqual(c.post(f"/api/events/{ev.id}/pay/", {"reference": "ABC12345"}, format="json").status_code, 400)  # not registered
        c.post(f"/api/events/{ev.id}/register/", {}, format="json")
        self.assertEqual(c.post(f"/api/events/{ev.id}/pay/", {"reference": "x y"}, format="json").status_code, 400)
        self.assertEqual(c.post(f"/api/events/{ev.id}/pay/", {"reference": "ABC12345"}, format="json").json()["status"], "submitted")
        self.assertEqual(c.get(f"/api/events/{ev.id}/").json()["my_payment"], "submitted")

        other = self.client_for(self.m_a2)
        other.post(f"/api/events/{ev.id}/register/", {}, format="json")
        self.assertEqual(other.post(f"/api/events/{ev.id}/pay/", {"reference": "abc12345"}, format="json").status_code, 400)  # reused ID

        reg = Registration.objects.get(event=ev, user=self.m_a1)
        url = f"/api/events/{ev.id}/registrations/{reg.id}/payment/"
        self.assertEqual(c.post(url, {"action": "confirm"}, format="json").status_code, 404)
        r = self.client_for(self.national).post(url, {"action": "reject"}, format="json")
        self.assertEqual(r.json()["payment_status"], "rejected")
        self.assertTrue(Notification.objects.filter(user=self.m_a1, title__startswith="Payment").exists())
        c.post(f"/api/events/{ev.id}/pay/", {"reference": "ABC99999"}, format="json")
        self.client_for(self.national).post(url, {"action": "confirm"}, format="json")
        self.assertEqual(Payment.objects.get(registration=reg).status, "confirmed")
        self.assertEqual(c.post(f"/api/events/{ev.id}/pay/", {"reference": "ABC00000"}, format="json").status_code, 400)

        reg2 = Registration.objects.get(event=ev, user=self.m_a2)
        r = self.client_for(self.national).post(f"/api/events/{ev.id}/registrations/{reg2.id}/payment/", {"action": "cash"}, format="json")
        self.assertEqual((r.json()["payment_status"], r.json()["payment_method"]), ("confirmed", "cash"))
        self.assertTrue(AuditLog.objects.filter(action="payment_cash").exists())

    def test_free_event_takes_no_payment(self):
        ev = self.event()
        c = self.client_for(self.m_a1)
        c.post(f"/api/events/{ev.id}/register/", {}, format="json")
        self.assertEqual(c.post(f"/api/events/{ev.id}/pay/", {"reference": "ABC12345"}, format="json").status_code, 400)

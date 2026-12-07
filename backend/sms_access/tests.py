import hashlib
import hmac
import json
from datetime import timedelta
from unittest import mock

from django.test import override_settings

from events.models import Event, Registration
from events.tests import EventFixture

from .models import InboundSMSReceipt

A = Event.Audience


@override_settings(USSD_CALLBACK_TOKEN="tok123", USSD_SERVICE_CODE="")
class USSDTests(EventFixture):
    def ussd(self, user, data="", token="tok123"):
        body = {"msisdn": user.phone.replace("+", ""), "sequenceID": "s1", "timestamp": "t", "data": data}
        return self.client.post(f"/api/ussd/shared/{token}/", json.dumps(body), content_type="application/json")

    def test_menu_and_register_by_ussd(self):
        ev = self.event(title="Beach games")
        self.assertEqual(self.ussd(self.m_a1, token="wrong").status_code, 404)
        self.assertIn("1 Events", self.ussd(self.m_a1).json()["message"])
        self.assertIn("Beach games", self.ussd(self.m_a1, "1").json()["message"])
        r = self.ussd(self.m_a1, "1*1*1").json()
        self.assertEqual((r["message"], r["continueFlag"]), ("Registration confirmed.", 1))
        self.assertEqual(Registration.objects.get(event=ev, user=self.m_a1).status, "confirmed")
        self.assertIn("cancelled", self.ussd(self.m_a1, "2*1*1").json()["message"])

    def test_paid_and_private_events_not_offered(self):
        self.event(title="Paid trip", price="20.00")
        self.event(A.WARD, self.a1.id, title="Ward only")
        self.assertIn("No upcoming public events", self.ussd(self.m_a1, "1").json()["message"])


@override_settings(ESMS_WEBHOOK_SECRET="sec", ESMS_API_KEY="esms_test_x", ESMS_TWO_WAY_SERVICE_ID="svc", ESMS_KEYWORD="MB")
class InboundSMSTests(EventFixture):
    def sms(self, text, msg_id="m1", secret="sec"):
        raw = json.dumps({"event": "message.inbound", "id": msg_id, "from": self.m_a1.phone, "service_id": "svc",
                          "body_without_keyword": text}).encode()
        sig = "sha256=" + hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
        return self.client.post("/api/sms/inbound/esms/", raw, content_type="application/json", HTTP_X_WEBHOOK_SIGNATURE=sig)

    @mock.patch("sms_access.views._send_reply")
    def test_join_by_sms_once_per_message(self, send):
        ev = self.event(title="Choir night", starts_at=self.now + timedelta(days=2), ends_at=self.now + timedelta(days=2, hours=2))
        self.assertEqual(self.sms("EVENTS", secret="bad").status_code, 401)
        self.assertEqual(self.sms("EVENTS").status_code, 204)
        self.assertIn(ev.pk.hex[:8].upper(), send.call_args.args[2])
        code = ev.pk.hex[:8].upper()
        self.assertEqual(self.sms(f"JOIN {code}", "m2").status_code, 204)
        self.assertEqual(send.call_args.args[2], "Registration confirmed.")
        self.assertEqual(self.sms(f"JOIN {code}", "m2").status_code, 204)  # provider retry: no second reply
        self.assertEqual(send.call_count, 2)
        self.assertEqual(InboundSMSReceipt.objects.count(), 2)
        self.assertTrue(Registration.objects.filter(event=ev, user=self.m_a1, status="confirmed").exists())

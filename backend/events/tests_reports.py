import csv
import io
from datetime import timedelta

from moderation.models import AuditLog

from .models import CheckIn, Registration
from .reports import safe_cell
from .tests import EventFixture


class ReportFixture(EventFixture):
    def setUp(self):
        super().setUp()
        self.e = self.event(title="Devotional: Faith & Works", capacity=50)
        self.pending = self.member("+233241000080", self.a1)
        regs = {
            self.m_a1: "confirmed", self.m_a2: "confirmed", self.friend: "confirmed",
            self.m_b1: "waitlist", self.pending: "pending",
        }
        self.regs = {u: Registration.objects.create(event=self.e, user=u, status=s) for u, s in regs.items()}
        for u, method in ((self.m_a1, "qr"), (self.friend, "manual")):
            CheckIn.objects.create(registration=self.regs[u], event=self.e, user=u,
                                   checked_in_at=self.e.starts_at, checked_in_by=self.gp_admin, method=method)


class EventReportTests(ReportFixture):
    def test_numbers(self):
        r = self.client_for(self.gp_admin).get(f"/api/events/{self.e.id}/report/").json()
        self.assertEqual(r["registrations"], {"pending": 1, "confirmed": 3, "rejected": 0, "cancelled": 0, "waitlist": 1})
        self.assertEqual(r["confirmed"], {"members": 2, "friends": 1})
        self.assertEqual(r["checked_in"], {"members": 1, "friends": 1, "total": 2, "qr": 1, "manual": 1})
        self.assertEqual(r["attendance_rate"], 0.667)
        self.assertEqual(
            [(w["ward"], w["confirmed"], w["checked_in"]) for w in r["by_ward"]],
            [("Labadi", 1, 0), ("Osu", 1, 1), (None, 1, 1)],
        )

    def test_only_managers(self):
        for u in (self.rep_a1, self.m_a1, self.m_b1):
            c = self.client_for(u)
            self.assertEqual(c.get(f"/api/events/{self.e.id}/report/").status_code, 404)
            self.assertEqual(c.get(f"/api/events/{self.e.id}/export/").status_code, 404)
        for u in (self.stake_leader, self.national):
            self.assertEqual(self.client_for(u).get(f"/api/events/{self.e.id}/report/").status_code, 200)

    def test_empty_event(self):
        e = self.event(title="Empty")
        r = self.client_for(self.gp_admin).get(f"/api/events/{e.id}/report/").json()
        self.assertEqual((r["attendance_rate"], r["by_ward"], r["checked_in"]["total"]), (None, [], 0))


class ExportTests(ReportFixture):
    def test_csv(self):
        self.m_a2.display_name = "=HYPERLINK(\"http://evil\")"
        self.m_a2.privacy_show_phone = True
        self.m_a2.save()
        r = self.client_for(self.gp_admin).get(f"/api/events/{self.e.id}/export/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r["Content-Type"], "text/csv; charset=utf-8")
        self.assertIn('filename="attendance-devotional-faith-works-', r["Content-Disposition"])
        text = r.content.decode("utf-8")
        self.assertTrue(text.startswith("﻿"))
        rows = list(csv.reader(io.StringIO(text.lstrip("﻿"))))
        self.assertEqual(rows[0][0], "Name")
        self.assertEqual(len(rows), 1 + 5)
        by_reg = {row[4]: row for row in rows[1:] if row[4] != "confirmed"}
        self.assertEqual(set(by_reg), {"waitlist", "pending"})
        evil = next(row for row in rows if row[0].startswith("'="))
        self.assertEqual(evil[-1], "'" + self.m_a2.phone)  # leading + is escaped too; keeps it text in Excel
        others = [row for row in rows[1:] if row is not evil]
        self.assertTrue(all(row[-1] == "" for row in others))  # phone hidden unless the person allowed it
        checked = [row for row in rows[1:] if row[5]]
        self.assertEqual(sorted(row[6] for row in checked), ["manual", "qr"])
        log = AuditLog.objects.get(action="attendance_exported")
        self.assertEqual((log.actor, log.data["rows"]), (self.gp_admin, 5))

    def test_safe_cell(self):
        self.assertEqual([safe_cell(v) for v in ("=1+1", "+233", "-x", "@a", "Ama", None, 3)],
                         ["'=1+1", "'+233", "'-x", "'@a", "Ama", "", "3"])


class SummaryTests(ReportFixture):
    def test_list_my_events(self):
        rows = self.client_for(self.gp_admin).get("/api/reports/events/").json()
        self.assertEqual([(r["title"], r["confirmed"], r["checked_in"], r["attendance_rate"]) for r in rows],
                         [("Devotional: Faith & Works", 3, 2, 0.667)])
        self.assertEqual(self.client_for(self.rep_a1).get("/api/reports/events/").json(), [])
        self.assertEqual(self.client_for(self.m_a1).get("/api/reports/events/").json(), [])

    def test_date_range(self):
        c = self.client_for(self.gp_admin)
        day = (self.e.starts_at + timedelta(days=1)).date().isoformat()
        self.assertEqual(c.get(f"/api/reports/events/?from={day}").json(), [])
        self.assertEqual(c.get(f"/api/reports/events/?from={day}&to=2020-01-01").status_code, 400)
        self.assertEqual(c.get("/api/reports/events/?from=bad").status_code, 400)

from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User

from .models import Book, Verse


class ScriptureTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.john = Book.objects.create(volume="nt", volume_title="New Testament", name="John", order=1, chapters=21)
        cls.dc = Book.objects.create(volume="dc", volume_title="Doctrine and Covenants", name="Doctrine and Covenants", order=2, chapters=138)
        Verse.objects.create(book=cls.john, chapter=3, number=16, text="For God so loved the world")
        Verse.objects.create(book=cls.john, chapter=3, number=17, text="For God sent not his Son")
        Verse.objects.create(book=cls.dc, chapter=4, number=2, text="O ye that embark in the service of God")

    def setUp(self):
        self.c = APIClient()
        self.c.force_authenticate(User.objects.create_user("+233240000009"))

    def test_library_groups_books_by_volume(self):
        vols = self.c.get("/api/scriptures/").json()
        self.assertEqual([v["title"] for v in vols], ["New Testament", "Doctrine and Covenants"])
        self.assertEqual(vols[0]["books"][0]["name"], "John")

    def test_chapter(self):
        r = self.c.get(f"/api/scriptures/{self.john.id}/3/").json()
        self.assertEqual([v["number"] for v in r["verses"]], [16, 17])
        self.assertEqual(r["title"], "John 3")
        self.assertEqual(self.c.get(f"/api/scriptures/{self.dc.id}/4/").json()["title"], "Section 4")
        self.assertEqual(self.c.get(f"/api/scriptures/{self.john.id}/99/").status_code, 404)

    def test_search_words_and_references(self):
        r = self.c.get("/api/scriptures/search/", {"q": "loved the"}).json()
        self.assertEqual([x["reference"] for x in r["results"]], ["John 3:16"])
        r = self.c.get("/api/scriptures/search/", {"q": "god, loved"}).json()  # words in any order, punctuation ignored
        self.assertEqual([x["reference"] for x in r["results"]], ["John 3:16"])
        self.assertEqual(self.c.get("/api/scriptures/search/", {"q": "john 3:16"}).json()["go"], {"book": self.john.id, "chapter": 3, "verse": 16})
        self.assertEqual(self.c.get("/api/scriptures/search/", {"q": "D&C 4"}).json()["go"]["book"], self.dc.id)
        self.assertEqual(self.c.get("/api/scriptures/search/", {"q": "go"}).json()["results"], [])

    def test_download_has_every_verse(self):
        import gzip, json
        r = self.c.get("/api/scriptures/download/")
        self.assertEqual(r["Content-Encoding"], "gzip")
        pack = json.loads(gzip.decompress(r.content))
        self.assertEqual(pack["version"], 3)
        john = pack["volumes"][0]["books"][0]
        self.assertEqual((john["id"], john["verses"][0]), (self.john.id, [3, 16, "For God so loved the world"]))

    def test_needs_sign_in(self):
        self.assertEqual(APIClient().get("/api/scriptures/").status_code, 401)


class LoadTests(TestCase):
    def test_loads_all_standard_works_once(self):
        call_command("load_scriptures", verbosity=0)
        self.assertEqual(Book.objects.count(), 87)
        self.assertEqual(Verse.objects.count(), 41995)
        self.assertEqual(Book.objects.first().name, "Genesis")
        call_command("load_scriptures", verbosity=0)  # second run changes nothing
        self.assertEqual(Verse.objects.count(), 41995)

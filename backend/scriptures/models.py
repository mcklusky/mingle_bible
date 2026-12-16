from django.db import models


class Book(models.Model):
    """One book of the standard works (decision 070). Loaded by `load_scriptures`, never edited."""

    volume = models.CharField(max_length=4)  # ot, nt, bom, dc, pgp
    volume_title = models.CharField(max_length=40)
    name = models.CharField(max_length=60, unique=True)
    order = models.PositiveSmallIntegerField(unique=True)
    chapters = models.PositiveSmallIntegerField()

    class Meta:
        ordering = ["order"]

    def __str__(self):
        return self.name


class Verse(models.Model):
    book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="verses")
    chapter = models.PositiveSmallIntegerField()
    number = models.PositiveSmallIntegerField()
    text = models.TextField()

    class Meta:
        ordering = ["book__order", "chapter", "number"]
        constraints = [models.UniqueConstraint(fields=["book", "chapter", "number"], name="unique_verse")]
        indexes = [models.Index(fields=["book", "chapter"])]

    def __str__(self):
        return f"{self.book} {self.chapter}:{self.number}"

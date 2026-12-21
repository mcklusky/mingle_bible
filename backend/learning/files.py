"""Hand-in files: checked by content (not by name), kept out of the public media folder, served only to the learner and the class's managers."""
import os
import zipfile

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from rest_framework import serializers

from common.images import ImageUploadField

MAX_BYTES = 10 * 1024 * 1024
OFFICE = {  # the part each Office format must contain, and its MIME type
    "docx": ("word/document.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    "pptx": ("ppt/presentation.xml", "application/vnd.openxmlformats-officedocument.presentationml.presentation"),
    "xlsx": ("xl/workbook.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
}
ALLOWED = "Use a PDF, Word, PowerPoint or Excel file, or a JPG, PNG or WebP photo."


class PrivateStorage(FileSystemStorage):
    """Reads PRIVATE_MEDIA_ROOT when used, so tests can point it at a temp folder."""

    @property
    def base_location(self):
        return settings.PRIVATE_MEDIA_ROOT

    @property
    def location(self):
        return os.path.abspath(self.base_location)


def private_storage():
    return PrivateStorage()


def clean_name(name, ext):
    stem = "".join(c for c in name.rsplit(".", 1)[0] if c.isalnum() or c in " -_()").strip()[:80] or "work"
    return f"{stem}.{ext}"


def check_upload(f):
    """Returns (file, display name, MIME type) or raises ValidationError."""
    if f.size > MAX_BYTES:
        raise serializers.ValidationError("The file must be under 10 MB.")
    head = f.read(8)
    f.seek(0)
    if head.startswith(b"%PDF-"):
        return f, clean_name(f.name, "pdf"), "application/pdf"
    if head.startswith(b"PK\x03\x04"):
        try:
            with zipfile.ZipFile(f) as z:
                names = set(z.namelist())  # reads the directory only, never extracts
        except (zipfile.BadZipFile, OSError):
            raise serializers.ValidationError(ALLOWED)
        f.seek(0)
        for ext, (part, mime) in OFFICE.items():
            if part in names and "[Content_Types].xml" in names:
                return f, clean_name(f.name, ext), mime
        raise serializers.ValidationError(ALLOWED)
    try:
        photo = ImageUploadField(max_px=2000).to_internal_value(f)  # re-encodes: strips EXIF/GPS
    except serializers.ValidationError:
        raise serializers.ValidationError(ALLOWED)
    return photo, clean_name(f.name, "webp"), "image/webp"

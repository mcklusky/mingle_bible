from io import BytesIO

from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework import serializers

MAX_UPLOAD_BYTES = 5 * 1024 * 1024


class ImageUploadField(serializers.FileField):
    """Accepts JPEG/PNG/WebP up to 5 MB; returns a WebP no larger than max_px, with EXIF (incl. GPS) removed."""

    def __init__(self, max_px, **kwargs):
        self.max_px = max_px
        super().__init__(**kwargs)

    def to_internal_value(self, data):
        f = super().to_internal_value(data)
        if f.size > MAX_UPLOAD_BYTES:
            raise serializers.ValidationError("Photo must be under 5 MB.")
        try:
            img = Image.open(f)
            if img.format not in ("JPEG", "PNG", "WEBP"):
                raise serializers.ValidationError("Use a JPG, PNG or WebP photo.")
            img.load()
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
            raise serializers.ValidationError("That file is not a photo we can read.")
        # Re-encoding drops EXIF; exif_transpose keeps the photo the right way up first.
        img = ImageOps.exif_transpose(img).convert("RGB")
        img.thumbnail((self.max_px, self.max_px))
        out = BytesIO()
        img.save(out, "WEBP", quality=80)
        return ContentFile(out.getvalue(), name="image.webp")


def replace_image(instance, field, new_file):
    """Save new_file into instance.<field> and delete the old file."""
    f = getattr(instance, field)
    old = f.name if f else None
    f.save(new_file.name, new_file, save=True)
    if old:
        f.storage.delete(old)

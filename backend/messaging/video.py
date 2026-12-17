"""Compress chat videos with the same ffmpeg settings as reels (about 1 Mbit/s, poster frame)."""
import logging
import subprocess

from django.core.files import File

from community.reel_video import ReelError, encoded

from .models import Message

log = logging.getLogger(__name__)
MAX_SECONDS = 60


def compress(m: Message) -> None:
    try:
        with encoded(m.video_source.path, MAX_SECONDS, "Videos") as (seconds, mp4, jpg):
            with open(mp4, "rb") as v, open(jpg, "rb") as p:
                m.video.save("v.mp4", File(v), save=False)
                m.video_poster.save("p.jpg", File(p), save=False)
        m.video_seconds, m.video_state = round(seconds, 1), "ready"
    except ReelError:
        m.video_state = "failed"
    except (subprocess.SubprocessError, OSError) as e:
        log.warning("chat video %s failed to compress: %s", m.pk, e)
        m.video_state = "failed"
    m.video_source.delete(save=False)
    m.save()


def process_pending(limit=3) -> int:
    msgs = list(Message.objects.filter(video_state="processing").order_by("created_at")[:limit])
    for m in msgs:
        compress(m)
    return len(msgs)

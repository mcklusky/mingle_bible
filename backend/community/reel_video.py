"""Compress an uploaded reel with ffmpeg: H.264/AAC MP4, at most 960px on the long side, ~1 Mbit/s,
so a 30-second reel is about 3-5 MB to stream on Ghanaian mobile data. Plus a JPEG poster frame."""
import json
import logging
import os
import subprocess
import tempfile

from django.core.files import File

from .models import ContentStatus, Reel

log = logging.getLogger(__name__)
LONG_SIDE = 960
SCALE = f"scale='if(gt(iw,ih),min({LONG_SIDE},iw),-2)':'if(gt(iw,ih),-2,min({LONG_SIDE},ih))'"


class ReelError(Exception):
    pass


def _run(args, timeout):
    return subprocess.run(args, capture_output=True, timeout=timeout, check=True)


def probe_seconds(path: str) -> float:
    out = _run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", path], 60).stdout
    try:
        return float(json.loads(out)["format"]["duration"])
    except (KeyError, ValueError, TypeError) as e:
        raise ReelError("That file isn't a video we can play.") from e


def compress(reel: Reel) -> None:
    """Fill reel.video/poster/duration and mark it ready, or mark it failed with a reason."""
    src = reel.source.path
    try:
        seconds = probe_seconds(src)
        if seconds > Reel.MAX_SECONDS + 1:
            raise ReelError(f"Reels can be up to {Reel.MAX_SECONDS} seconds. Trim it and try again.")
        with tempfile.TemporaryDirectory() as tmp:
            mp4, jpg = os.path.join(tmp, "v.mp4"), os.path.join(tmp, "p.jpg")
            _run(["nice", "-n", "10", "ffmpeg", "-y", "-v", "error", "-i", src, "-t", str(Reel.MAX_SECONDS),
                  "-vf", SCALE, "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-maxrate", "1200k",
                  "-bufsize", "2400k", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-ac", "2",
                  "-movflags", "+faststart", "-threads", "1", mp4], 600)
            _run(["ffmpeg", "-y", "-v", "error", "-ss", str(min(0.5, seconds / 2)), "-i", mp4, "-frames:v", "1",
                  "-vf", SCALE, "-q:v", "5", jpg], 120)
            with open(mp4, "rb") as v, open(jpg, "rb") as p:
                reel.video.save(f"{reel.pk}.mp4", File(v), save=False)
                reel.poster.save(f"{reel.pk}.jpg", File(p), save=False)
        reel.duration, reel.state = round(seconds, 1), Reel.State.READY
    except ReelError as e:
        reel.state, reel.fail_reason = Reel.State.FAILED, str(e)
    except (subprocess.SubprocessError, OSError) as e:
        log.warning("reel %s failed to compress: %s", reel.pk, e)
        reel.state, reel.fail_reason = Reel.State.FAILED, "We couldn't process that video. Try another one."
    reel.source.delete(save=False)
    reel.save()


def process_pending(limit=3) -> int:
    done = 0
    for reel in Reel.objects.filter(state=Reel.State.PROCESSING).exclude(status=ContentStatus.DELETED).order_by("created_at")[:limit]:
        compress(reel)
        done += 1
    return done

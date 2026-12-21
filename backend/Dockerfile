FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
# ffmpeg compresses reels (community/reel_video.py).
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
RUN useradd --create-home app && mkdir -p /app/media /app/private /app/staticfiles && chown app /app/media /app/private /app/staticfiles
USER app
EXPOSE 8000
# Migrations run on start: fine for one instance, revisit if the API is ever scaled out.
CMD ["sh", "-c", "python manage.py migrate --noinput && python manage.py collectstatic --noinput && gunicorn config.wsgi --bind 0.0.0.0:8000 --workers 3 --threads 4 --worker-class gthread --timeout 120 --access-logfile -"]

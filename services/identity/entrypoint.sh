#!/bin/sh
set -eu
case "${1:-serve}" in
  serve)
    exec gunicorn config.wsgi:application --no-control-socket \
      --bind "0.0.0.0:${DJANGO_PORT:-8000}" --worker-class gthread \
      --workers "${GUNICORN_WORKERS:-2}" --threads "${GUNICORN_THREADS:-8}" \
      --worker-tmp-dir /dev/shm --timeout 30 --graceful-timeout 20 \
      --max-requests 5000 --max-requests-jitter 500 --error-logfile - ;;
  migrate) exec python manage.py migrate --noinput ;;
  worker) exec python manage.py run_worker ;;
  *) exec python manage.py "$@" ;;
esac

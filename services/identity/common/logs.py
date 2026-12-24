import json
import logging
import uuid
from datetime import UTC, datetime

from common.middleware import request_id_var

_STANDARD = set(vars(logging.makeLogRecord({}))) | {"message", "asctime", "request", "taskName"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(),
            "level": record.levelname.lower(),
            "service": "identity",
            "logger": record.name,
            "msg": record.getMessage(),
        }
        if request_id := request_id_var.get():
            entry["request_id"] = request_id
        entry.update({k: v for k, v in vars(record).items() if k not in _STANDARD})
        if record.exc_info:
            entry["exception"] = self.formatException(record.exc_info)
        return json.dumps(entry, default=str, ensure_ascii=False)


class SystemEventHandler(logging.Handler):
    """Forwards errors to the platform's System Health page. Best effort."""

    def emit(self, record: logging.LogRecord) -> None:
        # The stream is shown to administrators: message and exception type only,
        # never arguments, tracebacks or request data.
        try:
            from common.redis import client

            message = record.getMessage()[:500]
            if record.exc_info and record.exc_info[0]:
                message = f"{message} ({record.exc_info[0].__name__})"
            event = {
                "id": str(uuid.uuid4()),
                "kind": "system",
                "occurred_at": datetime.now(UTC).isoformat(),
                "level": "error",
                "source": "identity",
                "message": message,
                "metadata": {"logger": record.name, "request_id": request_id_var.get()},
            }
            client().xadd("platform:events", {"data": json.dumps(event)}, maxlen=100_000)
        except Exception:  # noqa: S110 - the same record already went to stdout
            pass

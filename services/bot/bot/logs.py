"""JSON logs, plus errors as system events for the admin dashboard."""

import asyncio
import json
import logging
import uuid
from datetime import UTC, datetime

from redis.asyncio import Redis

_STANDARD = set(vars(logging.makeLogRecord({}))) | {"message", "asctime", "taskName"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(),
            "level": record.levelname.lower(),
            "service": "bot",
            "logger": record.name,
            "msg": record.getMessage(),
        }
        entry.update({k: v for k, v in vars(record).items() if k not in _STANDARD})
        if record.exc_info:
            entry["exception"] = self.formatException(record.exc_info)
        return json.dumps(entry, default=str, ensure_ascii=False)


def setup(level: str) -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter())
    logging.basicConfig(level=level.upper(), handlers=[handler], force=True)
    logging.getLogger("aiohttp.access").setLevel(logging.WARNING)


class SystemEventHandler(logging.Handler):
    """Sends errors to the platform's event stream. Best effort."""

    def __init__(self, redis: Redis):
        super().__init__(logging.ERROR)
        self._redis = redis
        self._tasks: set[asyncio.Task] = set()

    def emit(self, record: logging.LogRecord) -> None:
        message = record.getMessage()[:500]
        if record.exc_info and record.exc_info[0]:
            message = f"{message} ({record.exc_info[0].__name__})"
        event = {
            "id": str(uuid.uuid4()),
            "kind": "system",
            "occurred_at": datetime.now(UTC).isoformat(),
            "level": "error",
            "source": "bot",
            "message": message,
            "metadata": {"logger": record.name},
        }
        try:
            task = asyncio.get_running_loop().create_task(self._send(json.dumps(event)))
        except RuntimeError:  # no loop: startup or shutdown, stdout has the record
            return
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    async def _send(self, data: str) -> None:
        try:
            await self._redis.xadd("platform:events", {"data": data}, maxlen=100_000)
        except Exception:
            logging.getLogger(__name__).warning("system event was not stored")

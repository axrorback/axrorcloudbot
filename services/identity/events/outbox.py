import json

from django.db import transaction

from common.redis import client
from events.models import OutboxEvent

STREAM = "platform:events"
STREAM_MAX_LENGTH = 100_000


def audit(action: str, actor, request, *, resource=("", ""), metadata: dict | None = None) -> None:
    event = OutboxEvent()
    event.payload = {
        "id": str(event.pk),
        "kind": "audit",
        "occurred_at": event.created_at.isoformat(),
        "actor_id": str(actor.pk) if actor else None,
        "actor_name": actor.display_name if actor else "",
        "action": action,
        "resource_type": resource[0],
        "resource_id": str(resource[1]),
        "ip": getattr(request, "client_ip", ""),
        "metadata": metadata or {},
    }
    event.save(force_insert=True)


@transaction.atomic
def relay(batch_size: int = 100) -> int:
    """Moves events to Redis. If the commit fails they are sent again; ids deduplicate."""
    events = list(
        OutboxEvent.objects.select_for_update(skip_locked=True).order_by("created_at")[:batch_size]
    )
    if not events:
        return 0
    pipe = client().pipeline(transaction=False)
    for event in events:
        pipe.xadd(STREAM, {"data": json.dumps(event.payload)}, maxlen=STREAM_MAX_LENGTH)
    pipe.execute()
    OutboxEvent.objects.filter(pk__in=[event.pk for event in events]).delete()
    return len(events)

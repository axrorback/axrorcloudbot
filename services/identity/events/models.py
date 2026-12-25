import uuid

from django.db import models
from django.utils import timezone


class OutboxEvent(models.Model):
    """An audit event waiting for relay. Written in the transaction it describes."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid7, editable=False)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    payload = models.JSONField()

    def __str__(self):
        return str(self.pk)

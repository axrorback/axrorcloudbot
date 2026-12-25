from django.db import models


class Language(models.TextChoices):
    UZ = "uz", "O'zbekcha"
    EN = "en", "English"

    @classmethod
    def from_telegram(cls, code: str) -> str:
        """Uzbek is the main audience, so only an explicit other language gets English."""
        return cls.UZ if not code or code.lower().startswith("uz") else cls.EN


class Profile(models.Model):
    user = models.OneToOneField(
        "accounts.User", on_delete=models.CASCADE, primary_key=True, related_name="profile"
    )
    language = models.CharField(max_length=2, choices=Language.choices, default=Language.UZ)
    # Validated by ReadingPreferencesSerializer. Empty until the user changes something.
    reading_preferences = models.JSONField(default=dict, blank=True)
    preferences_updated_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"Profile of {self.user_id}"

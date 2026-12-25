from rest_framework import serializers

from profiles.models import Language

_COLOR = r"^#[0-9a-fA-F]{6}$"
MIN_CONTRAST = 4.5  # WCAG AA for body text


class ProfileUpdateSerializer(serializers.Serializer):
    language = serializers.ChoiceField(choices=Language.choices)


class ReadingPreferencesSerializer(serializers.Serializer):
    theme = serializers.ChoiceField(choices=["light", "dark", "system"])
    font_family = serializers.ChoiceField(choices=["serif", "sans", "mono", "system"])
    font_size = serializers.IntegerField(min_value=14, max_value=28)
    line_height = serializers.FloatField(min_value=1.3, max_value=2.4)
    paragraph_spacing = serializers.FloatField(min_value=0.5, max_value=3)
    content_width = serializers.IntegerField(min_value=45, max_value=100)
    text_align = serializers.ChoiceField(choices=["left", "justify"])
    background_color = serializers.RegexField(_COLOR, allow_null=True)
    text_color = serializers.RegexField(_COLOR, allow_null=True)
    accent_color = serializers.RegexField(_COLOR, allow_null=True)

    def validate(self, data):
        background, text = data["background_color"], data["text_color"]
        if bool(background) != bool(text):
            raise serializers.ValidationError(
                {"text_color": "Choose background and text color together."}
            )
        if background and contrast(background, text) < MIN_CONTRAST:
            raise serializers.ValidationError(
                {"text_color": f"Contrast with the background must be at least {MIN_CONTRAST}:1."}
            )
        return data


class PreferencesResponseSerializer(serializers.Serializer):
    preferences = ReadingPreferencesSerializer(allow_null=True)
    updated_at = serializers.DateTimeField(allow_null=True)


def _luminance(color: str) -> float:
    def channel(offset: int) -> float:
        value = int(color[offset : offset + 2], 16) / 255
        return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4

    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)


def contrast(first: str, second: str) -> float:
    light, dark = sorted((_luminance(first), _luminance(second)), reverse=True)
    return (light + 0.05) / (dark + 0.05)

"""Typed access to environment variables. Collects every problem before failing."""

import os
from collections.abc import Callable
from typing import TypeVar

from django.core.exceptions import ImproperlyConfigured

T = TypeVar("T")

_problems: list[str] = []


def text(name: str, default: str | None = None) -> str:
    value = os.environ.get(name, "").strip()
    if value:
        return value
    if default is None:
        _problems.append(f"{name} is required")
        return ""
    return default


def secret(name: str) -> str:
    value = text(name)
    if value and len(value) < 32:
        _problems.append(f"{name} must be at least 32 characters")
    return value


def integer(name: str, default: int, *, minimum: int = 1) -> int:
    return _parsed(name, default, int, lambda v: v >= minimum, f"an integer >= {minimum}")


def choice(name: str, default: str, allowed: tuple[str, ...]) -> str:
    return _parsed(name, default, str, lambda v: v in allowed, f"one of {', '.join(allowed)}")


def csv(name: str) -> list[str]:
    return [item.strip() for item in os.environ.get(name, "").split(",") if item.strip()]


def problem(message: str) -> None:
    _problems.append(message)


def check() -> None:
    if _problems:
        raise ImproperlyConfigured("Invalid configuration: " + "; ".join(_problems))


def _parsed[T](
    name: str, default: T, cast: Callable[[str], T], valid: Callable[[T], bool], expected: str
) -> T:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        value = cast(raw)
        if valid(value):
            return value
    except ValueError:
        pass
    _problems.append(f"{name} must be {expected}")
    return default

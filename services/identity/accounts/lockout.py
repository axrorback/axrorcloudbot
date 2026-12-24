"""Brute-force protection for password sign-in, counted in Redis."""

from django.core.cache import cache
from rest_framework.exceptions import Throttled

WINDOW = 15 * 60
# The username-only limit is high on purpose: a low one would let anyone lock
# the owner out by guessing wrong passwords from many addresses.
LIMITS = {"pair": 5, "ip": 20, "name": 50}


def _keys(username: str, ip: str) -> dict[str, str]:
    name = username.lower()
    return {
        "pair": f"login:pair:{name}:{ip}",
        "ip": f"login:ip:{ip}",
        "name": f"login:name:{name}",
    }


def assert_allowed(username: str, ip: str) -> None:
    keys = _keys(username, ip)
    counts = cache.get_many(keys.values())
    if any(counts.get(key, 0) >= LIMITS[kind] for kind, key in keys.items()):
        raise Throttled(wait=WINDOW, detail="Too many failed attempts. Try again later.")


def record_failure(username: str, ip: str) -> None:
    for key in _keys(username, ip).values():
        cache.add(key, 0, WINDOW)
        try:
            cache.incr(key)
        except ValueError:  # expired between the two calls
            cache.set(key, 1, WINDOW)


def reset(username: str, ip: str) -> None:
    keys = _keys(username, ip)
    cache.delete_many([keys["pair"], keys["name"]])

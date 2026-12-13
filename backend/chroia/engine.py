"""Thin adapter over the Rust engine. All colour maths happens there."""
import asyncio
from functools import lru_cache
from typing import Any, Callable

import chroia_engine as native

from .errors import ApiError

INTERPRETATIONS = ("true", "spark", "undertone", "chiaroscuro", "composed")


def call(fn: Callable, *args: Any, **kwargs: Any) -> Any:
    try:
        return fn(*args, **kwargs)
    except ValueError as e:
        raise ApiError(422, "invalid_colour_input", str(e)) from None


async def run(fn: Callable, *args: Any, **kwargs: Any) -> Any:
    """The engine releases the GIL, so a worker thread keeps the event loop free."""
    return await asyncio.to_thread(fn, *args, **kwargs)


@lru_cache(maxsize=8192)
def oklch(hex: str) -> tuple[float, float, float]:
    return tuple(native.color_info(hex)["oklch"])


def to_hex(l: float, c: float, h: float) -> str:
    return native.oklch_to_hex(min(max(l, 0.0), 1.0), max(c, 0.0), h % 360)

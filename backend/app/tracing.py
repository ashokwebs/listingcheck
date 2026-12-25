"""Optional tracing. Does nothing unless a tracer is switched on with use_tracer()."""

import json
from contextlib import contextmanager

_tracer = None


def use_tracer(tracer) -> None:
    global _tracer
    _tracer = tracer


@contextmanager
def span(name: str, **attributes):
    """Record one step. Values that are not plain text or numbers are stored as JSON."""
    if _tracer is None:
        yield lambda **_: None
        return
    with _tracer.start_as_current_span(name) as current:

        def add(**more) -> None:
            for key, value in more.items():
                current.set_attribute(key, value if isinstance(value, (str, int, float, bool)) else json.dumps(value))

        add(**attributes)
        yield add

"""Step 3, Verify: no quote, no claim.

A fact is kept only if its quote is really in the listing. This matters most
for facts that came from a language model, which can make things up.
"""

from .models import Fact


def verify_facts(facts: list[Fact], listing: str) -> tuple[list[Fact], int]:
    """Return the facts that can be proved, and how many were dropped."""
    kept = []
    for fact in facts:
        quote = fact.quote.strip()
        start = listing.find(quote) if quote else -1
        value_is_quoted = fact.source == "rule" or fact.value.lower() in quote.lower()
        if start == -1 or not value_is_quoted:
            continue
        kept.append(fact.model_copy(update={"quote": quote, "start": start, "end": start + len(quote)}))
    return kept, len(facts) - len(kept)

"""Runs the steps in order: extract, verify, rules."""

from . import model_reader
from .extract import clean_text, extract_facts
from .models import CheckResult
from .rules import four_answers
from .verify import verify_facts


def check_listing(text: str, free_hours: int | None = None) -> CheckResult:
    listing = clean_text(text)
    facts, dropped = verify_facts(extract_facts(listing), listing)

    if model_reader.is_enabled():
        try:
            suggested, dropped = verify_facts(model_reader.read_listing(listing), listing)
            facts = model_reader.add_missing_facts(facts, suggested)
            model_note = "Fixed rules and a language model read this listing."
        except model_reader.ModelError:
            model_note = "The language model did not answer, so only the fixed rules were used."
    else:
        model_note = "Only the fixed rules were used. No text left this app."

    answers = four_answers(facts, free_hours)
    return CheckResult(
        listing=listing,
        answers=answers,
        enough_information=any(answer.code != "not_stated" for answer in answers),
        dropped_quotes=dropped,
        model_note=model_note,
    )

"""Checks over the made-up listings. Scores are printed by evaluate.py."""

import pytest

from evaluate import evaluate


@pytest.mark.parametrize("name", ["listings.json", "second_set.json", "third_set.json", "fourth_set.json"])
def test_every_quote_shown_is_in_the_listing(name):
    score = evaluate(name)
    assert score["quotes_shown"] > 0
    assert score["quotes_not_in_listing"] == 0


def test_first_set_still_gives_the_expected_answers():
    assert evaluate("listings.json")["mistakes"] == []

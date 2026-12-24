"""The optional language model, tested with made-up replies. No network is used."""

import json

import httpx
import pytest

from app import model_reader
from app.checker import check_listing

LISTING = "Role: Web Intern\nKindly arrange a small sum for the welcome box.\nStipend: Rs 5,000 per month"


def reply_with(monkeypatch, *facts):
    monkeypatch.setattr(model_reader, "ask_model", lambda messages: json.dumps({"facts": facts}))


def cost(result):
    return next(a for a in result.answers if a.question == "cost")


def test_model_is_off_without_a_key(monkeypatch):
    monkeypatch.setattr(model_reader, "ask_model", lambda messages: pytest.fail("the model was called"))
    assert "No text left this app" in check_listing(LISTING).model_note


def test_model_can_point_at_a_line_the_rules_missed(monkeypatch, model_settings):
    line = "Kindly arrange a small sum for the welcome box."
    reply_with(monkeypatch, {"field": "fee", "value": "small sum", "quote": line})
    answer = cost(check_listing(LISTING))
    assert answer.code == "possible_fee"  # a question, never a certain fee
    assert answer.evidence[0].quote == line


def test_made_up_fee_from_the_model_never_reaches_the_student(monkeypatch, model_settings):
    reply_with(monkeypatch, {"field": "fee", "value": "Rs 999", "quote": "Pay Rs 999 today"})
    result = check_listing(LISTING)
    assert result.dropped_quotes == 1
    assert cost(result).code == "not_stated"


def test_model_cannot_replace_what_the_rules_found(monkeypatch, model_settings):
    reply_with(monkeypatch, {"field": "pay", "value": "Web Intern", "quote": "Role: Web Intern"})
    pay = next(a for a in check_listing(LISTING).answers if a.question == "pay")
    assert pay.code == "amount"


@pytest.mark.parametrize("reply", ["", "sorry", "{}", '{"facts": [1]}', '{"facts": 5}'])
def test_bad_reply_falls_back_to_the_rules(monkeypatch, model_settings, reply):
    monkeypatch.setattr(model_reader, "ask_model", lambda messages: reply)
    assert "only the fixed rules were used" in check_listing(LISTING).model_note


def test_network_error_falls_back_to_the_rules(monkeypatch, model_settings):
    def fail(*args, **kwargs):
        raise httpx.ConnectError("made-up failure")

    monkeypatch.setattr(httpx, "post", fail)
    assert "only the fixed rules were used" in check_listing(LISTING).model_note

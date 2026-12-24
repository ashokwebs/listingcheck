import time

import pytest

from app.extract import clean_text, extract_facts, is_fee_line, split_lines


@pytest.mark.parametrize("line", [
    "Refundable security deposit of Rs 999 before onboarding",
    "To confirm your seat, pay a registration fee of ₹499.",
    "Registration : ₹199/- only",
    "Kindly complete the payment of ₹849 to release your offer letter",
    "No registration fee, only a refundable deposit of Rs 500",
    "Certificate can be collected for Rs 299",
    "Students are charged Rs 2,000 every month for lab access.",
])
def test_lines_that_ask_the_student_for_money(line):
    assert is_fee_line(line)


@pytest.mark.parametrize("line", [
    "There is no application fee or training fee.",
    "Stipend: Rs 8,000 per month",
    "We pay Rs 6,000 a month",
    "We'll pay you Rs 6,500 per month",
    "You will build a fee collection dashboard for schools",
    "You will write tests for our fixed deposit screens",
])
def test_lines_that_do_not(line):
    assert not is_fee_line(line)


def test_short_forms_do_not_end_a_sentence():
    assert split_lines("Stipend is Rs. 500 a week. Apply now.") == ["Stipend is Rs. 500 a week.", "Apply now."]


def test_invisible_characters_cannot_hide_a_fee():
    text = clean_text("Registration f\u200bee: Rs 5\u200d00")
    assert text == "Registration fee: Rs 500"
    assert is_fee_line(text)


def test_programming_names_are_not_websites():
    assert not [fact for fact in extract_facts("Skills: ASP.NET, Node.js, Socket.IO") if fact.field == "website"]


@pytest.mark.parametrize("piece", ["Rs 1", "a.", "pay ", "10-", "no a ", "A ", "a@a.", "1,", "certificate "])
def test_long_strange_text_is_still_quick(piece):
    started = time.perf_counter()
    extract_facts((piece * 20_000)[:20_000])
    assert time.perf_counter() - started < 5

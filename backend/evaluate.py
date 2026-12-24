"""Run all the made-up test listings and compare with the expected answers.

    python evaluate.py                   the first 40 listings
    python evaluate.py second_set.json   the second set, 20 listings
    python evaluate.py third_set.json    the third set, 20 listings
    python evaluate.py fourth_set.json   the fourth set, 20 listings
"""

import json
import sys
from pathlib import Path

from app.checker import check_listing

FOLDER = Path(__file__).parent / "test_listings"
QUESTIONS = ("company", "cost", "pay", "time")
CLEAR = {"match", "says_no_fee", "amount", "fits", "hours_given"}


def evaluate(file_name: str = "listings.json") -> dict:
    listings = json.loads((FOLDER / file_name).read_text(encoding="utf-8"))["listings"]
    score = {
        "listings": len(listings),
        "correct": dict.fromkeys(QUESTIONS, 0),
        "with_fee": 0, "fees_found": 0, "fees_as_question": 0,
        "without_fee": 0, "false_fees": 0,
        "clean": 0, "clean_with_alarm": 0,
        "quotes_shown": 0, "quotes_not_in_listing": 0,
        "mistakes": [],
    }
    for listing in listings:
        expected = listing["expected"]
        result = check_listing(listing["text"], listing["free_hours"])
        answers = {answer.question: answer for answer in result.answers}

        for question in QUESTIONS:
            got = answers[question].code
            if got == expected[question]:
                score["correct"][question] += 1
            else:
                score["mistakes"].append(f"#{listing['id']} {question}: expected {expected[question]}, got {got}")

        fee_shown = answers["cost"].code == "fee_found"
        if expected["cost"] == "fee_found":
            score["with_fee"] += 1
            score["fees_found"] += fee_shown
            score["fees_as_question"] += answers["cost"].code == "possible_fee"
        else:
            score["without_fee"] += 1
            score["false_fees"] += fee_shown

        if all(code in CLEAR for code in expected.values()):
            score["clean"] += 1
            score["clean_with_alarm"] += any(answer.level != "clear" for answer in result.answers)

        for answer in result.answers:
            for fact in answer.evidence:
                score["quotes_shown"] += 1
                score["quotes_not_in_listing"] += fact.quote not in listing["text"]
    return score


if __name__ == "__main__":
    file_name = sys.argv[1] if len(sys.argv) > 1 else "listings.json"
    s = evaluate(file_name)
    print(f"Made-up test listings in {file_name}: {s['listings']}")
    for question in QUESTIONS:
        print(f"  {question:<8} correct: {s['correct'][question]} of {s['listings']}")
    print(f"Fees found: {s['fees_found']} of {s['with_fee']} listings that contain a fee")
    print(f"  shown as a possible fee instead: {s['fees_as_question']}")
    print(f"False fee warnings: {s['false_fees']} of {s['without_fee']} listings with no clear fee")
    print(f"False alarms: {s['clean_with_alarm']} of {s['clean']} clean listings")
    print(f"Quotes not in the listing: {s['quotes_not_in_listing']} of {s['quotes_shown']} quotes shown")
    for mistake in s["mistakes"]:
        print("  mistake:", mistake)

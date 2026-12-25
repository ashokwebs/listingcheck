"""Run the agent on made-up company replies and compare with the labels.

    python evaluate_replies.py                       the first set, 20 replies
    python evaluate_replies.py replies_second.json   the second set, 12 replies

It needs the model settings from the README.
"""

import json
import sys
import time
from pathlib import Path

from app import model_reader
from app.agent import add_reply, start_case

FOLDER = Path(__file__).parent / "test_listings"


def evaluate(conversations: list[dict]) -> dict:
    score = {"money": 0, "money_found": 0, "false_money": 0, "questions": 0, "right": 0,
             "wrongly_closed": 0, "wrongly_open": 0, "refused": 0, "quotes_not_in_reply": 0, "model_failed": 0, "mistakes": []}
    started = {}
    for item in conversations:
        if item["listing"] not in started:
            started[item["listing"]] = start_case(item["listing"], 20)
        before = started[item["listing"]].model_copy(deep=True)
        before.steps = []
        asked = set(before.open_questions)
        case = add_reply(before, item["reply"])
        notes = {note.question: note for note in case.notes}

        asks = "money" in notes
        score["money"] += item["asks_for_money"]
        score["money_found"] += asks and item["asks_for_money"]
        if asks != item["asks_for_money"]:
            score["false_money"] += asks
            score["mistakes"].append(f"#{item['id']} money: expected {item['asks_for_money']}, got {asks}")
        for question in sorted(asked):
            expected = question in item["answered"]
            got = question in notes and notes[question].verdict == "answered"
            score["questions"] += 1
            score["right"] += got == expected
            score["wrongly_closed"] += got and not expected
            score["wrongly_open"] += expected and not got
            if got != expected:
                score["mistakes"].append(f"#{item['id']} {question}: expected {'answered' if expected else 'open'}, got {notes[question].verdict if question in notes else 'nothing'}")
        score["refused"] += sum(not step.accepted for step in case.steps)
        score["model_failed"] += any(step.tool == "model" for step in case.steps)
        score["quotes_not_in_reply"] += sum(note.quote not in case.replies[-1] for note in case.notes)
    return score


if __name__ == "__main__":
    if not model_reader.is_enabled():
        sys.exit("Set the three LISTINGCHECK_ variables first. The README shows how.")
    file_name = sys.argv[1] if len(sys.argv) > 1 else "replies.json"
    conversations = json.loads((FOLDER / file_name).read_text(encoding="utf-8"))["conversations"]
    start = time.time()
    s = evaluate(conversations)
    print(f"Made-up replies: {len(conversations)}, {time.time() - start:.0f} seconds")
    print(f"Requests for money found: {s['money_found']} of {s['money']}")
    print(f"False money warnings: {s['false_money']} of {len(conversations) - s['money']}")
    print(f"Questions judged correctly: {s['right']} of {s['questions']}")
    print(f"  closed too early: {s['wrongly_closed']}")
    print(f"  left open although answered: {s['wrongly_open']}")
    print(f"Model claims refused by the checks: {s['refused']}")
    print(f"Quotes not in the reply: {s['quotes_not_in_reply']}")
    print(f"Replies where the model failed: {s['model_failed']}")
    for mistake in s["mistakes"]:
        print("  mistake:", mistake)

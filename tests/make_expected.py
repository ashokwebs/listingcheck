"""Write what the Python version finds in every test text, for parity.test.mjs to compare with.

Run from the repository root: backend/.venv/bin/python agentic-site/tests/make_expected.py
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
from app.extract import clean_text, extract_facts  # noqa: E402
from app.rules import four_answers  # noqa: E402
from app.verify import verify_facts  # noqa: E402

rows = []
for path in sorted((ROOT / "backend/test_listings").glob("*.json")):
    data = json.loads(path.read_text())
    items = [(row["text"], row.get("free_hours")) for row in data.get("listings", [])]
    for row in data.get("conversations", []):
        items += [(row["listing"], 20), (row["reply"], None)]
    for text, free_hours in items:
        listing = clean_text(text)
        facts, _ = verify_facts(extract_facts(listing), listing)
        rows.append({
            "text": text,
            "free_hours": free_hours,
            "facts": [[fact.field, fact.value, fact.quote] for fact in facts],
            "answers": [[a.question, a.code, a.explanation, a.ask_company, [[d.name, d.value] for d in a.details], [e.quote for e in a.evidence]]
                        for a in four_answers(facts, free_hours)],
        })
(Path(__file__).parent / "expected.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1) + "\n")
print(len(rows), "texts")

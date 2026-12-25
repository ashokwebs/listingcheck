"""Trace the agent and score its claims with Future AGI's open-source tools.

    pip install -r requirements-futureagi.txt
    python evaluate_futureagi.py

Every claim the agent made about a reply is judged against that reply with Future
AGI's evaluate() and a language model. As a control, the same claims are judged against a
different reply, where they should fail. If the control passed too, the scores
would mean nothing.

Traces go to docs/futureagi/trace.jsonl. With FI_API_KEY and FI_SECRET_KEY set,
they are sent to the Future AGI platform instead.
"""

import json
import os
import sys
import time
from pathlib import Path

import litellm
from fi.evals import evaluate
from fi_instrumentation import register
from fi_instrumentation.fi_types import ProjectType
from opentelemetry.sdk.trace.export import SpanExporter, SpanExportResult

from app import model_reader, tracing
from app.agent import add_reply, start_case

litellm.force_ipv4 = True
HERE = Path(__file__).parent
OUT = HERE.parent / "docs" / "futureagi"
CLAIMS = {
    "company": "The reply says who the company is",
    "cost": "The reply says the student does not have to pay",
    "pay": "The reply says what the internship pays",
    "time": "The reply says how much time the work needs",
    "money": "The reply asks the student to pay money",
}


class FileExporter(SpanExporter):
    """Write each span as one line of JSON."""

    def export(self, spans):
        with (OUT / "trace.jsonl").open("a", encoding="utf-8") as file:
            for span in spans:
                file.write(json.dumps({
                    "name": span.name, "id": f"{span.context.span_id:016x}",
                    "parent": f"{span.parent.span_id:016x}" if span.parent else None,
                    "ms": (span.end_time - span.start_time) // 1_000_000, "attributes": dict(span.attributes),
                }) + "\n")
        return SpanExportResult.SUCCESS


PROMPT = """Source:
{context}

Claim:
{output}

Score 1.0 if the source supports the whole claim, including the quoted words. Score 0.0 if it does not."""


def judge(claim: str, reply: str) -> bool:
    model = f"groq/{os.environ['LISTINGCHECK_MODEL']}"
    for _ in range(4):
        result = evaluate(prompt=PROMPT, engine="llm", output=claim, context=reply, model=model)
        # A call that hit a rate limit comes back with a score of 0. Do not count it as an answer.
        if result.status == "completed" and not result.error and '"score"' in (result.reason or ""):
            return result.score >= 0.5
        time.sleep(15)
    raise RuntimeError(f"The eval did not run: {result.status} {result.error or result.reason}")


def main() -> None:
    if not model_reader.is_enabled() or os.environ["LISTINGCHECK_PROVIDER"] != "groq":
        sys.exit("Set the three LISTINGCHECK_ variables for Groq first. The README shows how.")
    os.environ["GROQ_API_KEY"] = os.environ["LISTINGCHECK_API_KEY"]
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "trace.jsonl").unlink(missing_ok=True)
    online = bool(os.getenv("FI_API_KEY"))
    provider = register(project_name="listingcheck", project_type=ProjectType.OBSERVE, batch=False, verbose=False,
                        **({} if online else {"span_exporter": FileExporter()}))
    tracer = provider.get_tracer("listingcheck")
    tracing.use_tracer(tracer)

    conversations = json.loads((HERE / "test_listings" / "replies_second.json").read_text(encoding="utf-8"))["conversations"]
    claims = []
    for item in conversations[:4] + conversations[7:9]:
        with tracer.start_as_current_span(f"case {item['id']}"):
            case = add_reply(start_case(item["listing"], 20), item["reply"])
        claims += [(item["id"], f'{CLAIMS[note.question]}: "{note.quote}"', case.replies[-1])
                   for note in case.notes if note.verdict in ("answered", "asks_for_money")]
        time.sleep(2)
    provider.force_flush()
    if len({number for number, _, _ in claims}) < 2:
        sys.exit("Too few claims to judge. The model may have reached its daily limit.")

    rows = []
    for index, (number, claim, reply) in enumerate(claims):
        other = next(text for name, _, text in claims[index:] + claims if name != number)
        rows.append({"case": number, "claim": claim, "own_reply": judge(claim, reply), "other_reply": judge(claim, other)})
        time.sleep(5)
    (OUT / "scores.json").write_text(json.dumps({"model": os.environ["LISTINGCHECK_MODEL"], "rows": rows}, indent=1), encoding="utf-8")
    print(f"Claims judged: {len(rows)}")
    print(f"Supported by the reply they came from: {sum(row['own_reply'] for row in rows)}")
    print(f"Control, supported by a different reply: {sum(row['other_reply'] for row in rows)}")
    for row in rows:
        if not row["own_reply"] or row["other_reply"]:
            print("  look at:", row)


if __name__ == "__main__":
    main()

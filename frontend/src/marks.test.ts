import assert from "node:assert/strict";
import { test } from "node:test";
import { splitIntoPieces } from "./marks.ts";

const answer = (title: string, level: "warn" | "ask" | "clear", start: number, end: number, field = "fee") => ({
  question: "", title, label: "", level, explanation: "", advice: "", ask_company: null, details: [],
  evidence: [{ field, quote: "", start, end, source: "rule" as const }],
});

test("the pieces join back into the same listing", () => {
  const listing = "🚀 Fee: Rs 500\n<script>alert(1)</script>";
  const pieces = splitIntoPieces(listing, [answer("Cost", "warn", 2, 13)]);
  assert.equal(pieces.map((piece) => piece.text).join(""), listing);
  assert.equal(pieces.find((piece) => piece.level === "warn")?.text, "Fee: Rs 500");
});

test("when two answers use one line, the stronger level is shown", () => {
  const pieces = splitIntoPieces("one line", [answer("Time", "clear", 0, 8), answer("Cost", "warn", 0, 8)]);
  assert.deepEqual(pieces, [{ text: "one line", level: "warn", titles: ["Time", "Cost"] }]);
});

test("a listing with no quotes is one plain piece", () => {
  assert.deepEqual(splitIntoPieces("hello", []), [{ text: "hello", level: null, titles: [] }]);
});

test("a line that says there is no fee is never marked as asking for money", () => {
  assert.equal(splitIntoPieces("No fee", [answer("Cost", "warn", 0, 6, "no_fee")])[0].level, "ask");
});

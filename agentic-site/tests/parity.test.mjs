// The browser rules must give exactly what the Python rules give, on every test text.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { cleanText, extractFacts } from "../js/extract.js";
import { fourAnswers } from "../js/rules.js";

const rows = JSON.parse(await readFile(new URL("expected.json", import.meta.url), "utf8"));

test(`the same facts and answers as the Python version on ${rows.length} texts`, () => {
  for (const row of rows) {
    const facts = extractFacts(cleanText(row.text));
    assert.deepEqual(facts.map((fact) => [fact.field, fact.value, fact.quote]), row.facts, row.text);
    const answers = fourAnswers(facts, row.free_hours ?? null);
    assert.deepEqual(answers.map((a) => [a.question, a.code, a.explanation, a.ask ?? null, a.details.map((d) => [d.name, d.value]), a.evidence.map((e) => e.quote)]), row.answers, row.text);
  }
});

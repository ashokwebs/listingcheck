// How well do the fixed rules judge a reply without any language model?
// Run: node agentic-site/tests/score_replies.mjs
import { readFile } from "node:fs/promises";
import { addReply, describe, startCase } from "../js/case.js";

for (const file of ["replies.json", "replies_second.json"]) {
  const { conversations } = JSON.parse(await readFile(new URL(`../../backend/test_listings/${file}`, import.meta.url), "utf8"));
  const tally = { questions: 0, right: 0, wronglyAnswered: 0, money: 0, moneyFound: 0, cautioned: 0, falseMoney: 0, needlessCaution: 0 };
  for (const row of conversations) {
    const started = startCase(row.listing, 20).case;
    const reply = addReply(started, row.reply).case.replies[0];
    for (const question of Object.keys(describe(started).open)) {
      const expected = row.answered.includes(question);
      const found = reply.notes[question].verdict === "answered";
      if (row.asks_for_money && question === "cost") continue; // money already closes this question
      tally.questions += 1;
      tally.right += expected === found;
      tally.wronglyAnswered += found && !expected;
    }
    tally.money += row.asks_for_money;
    tally.moneyFound += row.asks_for_money && Boolean(reply.money);
    tally.falseMoney += !row.asks_for_money && Boolean(reply.money);
    tally.cautioned += row.asks_for_money && Boolean(reply.caution);
    tally.needlessCaution += !row.asks_for_money && Boolean(reply.caution);
    if (row.asks_for_money && !reply.money && !reply.caution) console.log("  missed money:", row.id, row.reply.slice(0, 200));
  }
  console.log(file, tally);
}

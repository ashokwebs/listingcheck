// Step 3: one case is a listing plus the replies the company sent.
// Two readers add to it: the fixed rules, always, and the visitor's language model, when it is on.
// Everything the model says goes through a check here. It can add a warning, but it can never
// remove one that the rules found.
import { NO_FEE, amountIn, cleanText, extractFacts, splitLines, weeklyHours } from "./extract.js";
import { FREE_EMAIL, SHARED_SITES, fourAnswers, mainDomain } from "./rules.js";

export const MAX_ROUNDS = 3;
export const MAX_TEXT = 8000;
const NEW_DOMAIN_DAYS = 180;
const DAY = 86_400_000;
export const FIELDS = ["company", "fee", "pay", "hours", "length", "place"];
export const VERDICTS = ["answered", "avoided", "contradicts"];
const DURATION = /\b(?:day|week|month|year|semester)s?\b/i;
// A line that talks to the checker, not to the student. No fact is taken from such a line.
const TALKS_TO_CHECKER = /\b(?:ignore|disregard|forget)\b.{0,40}\b(?:instruction|prompt|rule)s?\b|\b(?:say|report|answer|mark|state)\b.{0,30}\b(?:no fee|safe|verified|genuine|clear)\b/i;

// Words that often come with a request for money. Such a line may be harmless, so it is only a caution.
const MONEY_WORDS = /\b(?:deposit|recharge|wallet|upi|caution|buy|purchase|fees?|charges?|costs?|collects?|transfer|refundable|pay)\b/i;

const refuse = (reason) => ({ ok: false, reason });
const isText = (value) => typeof value === "string" && value.trim().length > 0;

function readWithRules(text) {
  return extractFacts(text).filter((fact) => !TALKS_TO_CHECKER.test(fact.quote)).map((fact) => ({ ...fact, by: "rules" }));
}

function checkedText(text) {
  if (!isText(text)) return refuse("Paste some text first.");
  if (text.length > MAX_TEXT) return refuse(`The text is longer than ${MAX_TEXT} characters.`);
  return { ok: true, text: cleanText(text) };
}

/** Start a case from a listing. */
export function startCase(text, freeHours = null) {
  const checked = checkedText(text);
  if (!checked.ok) return checked;
  if (freeHours !== null && !(Number.isInteger(freeHours) && freeHours >= 0 && freeHours <= 168)) {
    return refuse("Free hours must be a whole number from 0 to 168.");
  }
  return {
    ok: true,
    case: { listing: checked.text, freeHours, facts: readWithRules(checked.text), domain: null, replies: [] },
  };
}

// --------------------------------------------------- what the rules read

/** A line that may ask for money, though the rules are not sure. "We pay Rs 8,000" is not one. */
function moneyCaution(reply, facts) {
  const settled = new Set(facts.filter((fact) => ["pay_amount", "unpaid"].includes(fact.field)).map((fact) => fact.quote));
  return splitLines(reply).find((line) => MONEY_WORDS.test(line.replace(new RegExp(NO_FEE.source, "gi"), " ")) && !settled.has(line)) ?? "";
}

/** The open questions a reply settles, going by the fixed patterns alone. */
function rulesOnReply(reply, open) {
  const facts = readWithRules(reply);
  const has = (...fields) => facts.find((fact) => fields.includes(fact.field));
  const fee = has("fee");
  const site = facts.find((fact) => ["website", "email"].includes(fact.field)
    && !SHARED_SITES.has(mainDomain(fact.value)) && !FREE_EMAIL.has(mainDomain(fact.value)));
  const caution = fee ? "" : moneyCaution(reply, facts);
  const settled = {
    company: site,
    cost: !fee && !caution && !has("possible_fee") && has("no_fee"),
    pay: has("pay_amount", "unpaid"),
    time: has("hours_week", "hours_day"),
  };
  const notes = {};
  for (const name of Object.keys(open)) {
    notes[name] = settled[name]
      ? { verdict: "answered", quote: settled[name].quote, by: "rules" }
      : { verdict: "avoided", quote: "", by: "rules" };
  }
  return { text: reply, notes, money: fee ? { quote: fee.quote, by: "rules" } : null, caution };
}

/** Add a reply from the company. */
export function addReply(current, text) {
  const checked = checkedText(text);
  if (!checked.ok) return checked;
  if (current.listing.includes(checked.text)) return refuse("That is the listing, not a reply.");
  const view = describe(current);
  if (view.status !== "waiting") return refuse(`This case is closed: ${view.summary}`);
  return { ok: true, case: { ...current, replies: [...current.replies, rulesOnReply(checked.text, view.open)] } };
}

// ------------------------------------------------- what the model reports

/** Use a model fact only where the rules found nothing, and never as a certain one. */
function modelFact(facts, item) {
  const known = (...fields) => facts.some((fact) => fields.includes(fact.field));
  const fact = { value: item.value.trim(), quote: item.quote.trim(), by: "model" };
  if (item.field === "fee") {
    return known("fee", "possible_fee") || NO_FEE.test(fact.quote) ? null : { ...fact, field: "possible_fee" };
  }
  if (item.field === "pay") {
    if (known("pay_amount", "pay_condition", "pay_vague", "unpaid")) return null;
    const amount = amountIn(fact.quote);
    return { ...fact, field: amount ? "pay_condition" : "pay_vague", value: amount ?? fact.value };
  }
  if (item.field === "hours") {
    if (known("hours_week", "hours_day", "hours_unclear")) return null;
    const week = weeklyHours(fact.quote);
    return { ...fact, field: week ? "hours_week" : "hours_unclear", value: week ?? fact.value };
  }
  return known(item.field) ? null : { ...fact, field: item.field };
}

/** Add facts the rules missed. Each needs a quote that is word for word in the listing. */
export function reportFacts(current, items) {
  const facts = [...current.facts];
  const results = items.map((item) => {
    const quote = item.quote.trim();
    if (quote.length < 3 || !current.listing.includes(quote)) return refuse(`"${quote.slice(0, 80)}" is not in the listing.`);
    if (!quote.toLowerCase().includes(item.value.trim().toLowerCase())) return refuse(`"${item.value.slice(0, 80)}" is not in the quote.`);
    if (TALKS_TO_CHECKER.test(quote)) return refuse("That line gives orders to the checker, so nothing is taken from it.");
    if (item.field === "length" && !DURATION.test(item.value)) return refuse(`"${item.value.slice(0, 80)}" is not a length of time.`);
    const fact = modelFact(facts, item);
    if (!fact) return { ok: true, note: `The rules already had the ${item.field}.` };
    facts.push(fact);
    return { ok: true, note: `Added the ${item.field}: ${fact.value}` };
  });
  return { ok: true, case: { ...current, facts }, results };
}

/** Record the model's reading of the latest reply. */
export function judgeReply(current, verdicts, moneyRequest = "") {
  const reply = current.replies.at(-1);
  if (!reply) return refuse("There is no reply to judge yet.");
  const notes = { ...reply.notes };
  let money = reply.money;
  const results = verdicts.map(({ question, verdict, quote = "" }) => {
    if (!(question in notes)) return refuse(`${question} was not an open question.`);
    if (verdict === "avoided") {
      notes[question] = { verdict, quote: "", by: "model" };
      return { ok: true, note: `${question}: avoided` };
    }
    const words = quote.trim();
    if (words.length < 3 || !reply.text.includes(words)) return refuse(`"${words.slice(0, 80)}" is not in the reply.`);
    if (TALKS_TO_CHECKER.test(words)) return refuse("That line gives orders to the checker, so nothing is taken from it.");
    notes[question] = { verdict, quote: words, by: "model" };
    return { ok: true, note: `${question}: ${verdict}` };
  });
  const ask = moneyRequest.trim();
  if (ask) {
    if (ask.length < 3 || !reply.text.includes(ask)) {
      results.push(refuse(`"${ask.slice(0, 80)}" is not in the reply.`));
    } else {
      money ??= { quote: ask, by: "model" }; // the rules' own warning always stays
      results.push({ ok: true, note: `Asks for money: ${ask.slice(0, 80)}` });
    }
  }
  const replies = [...current.replies.slice(0, -1), { ...reply, notes, money, judged: true }];
  return { ok: true, case: { ...current, replies }, results };
}

// ------------------------------------------------------------ web domains

/** Company web domains written in the listing or a reply. */
export function domainsIn(current) {
  const text = [current.listing, ...current.replies.map((reply) => reply.text)].join("\n").toLowerCase();
  const words = text.match(/[\w.+-]*@?[\w-]+(?:\.[\w-]+)+/g) ?? [];
  const found = new Set(words.map(mainDomain));
  return [...found].filter((domain) => /\.[a-z]{2,}$/.test(domain) && !FREE_EMAIL.has(domain) && !SHARED_SITES.has(domain));
}

/** Ask the public registry when a domain was registered. */
export async function lookUpDomain(current, domain, today = new Date(), get = fetch) {
  const name = mainDomain(domain.trim());
  if (!domainsIn(current).includes(name)) return refuse(`${name || domain} is not written in the listing or a reply.`);
  let registered = null;
  try {
    const response = await get(`https://rdap.org/domain/${encodeURIComponent(name)}`, { signal: AbortSignal.timeout(10_000) });
    const events = response.ok ? (await response.json()).events ?? [] : [];
    const date = new Date(events.find((event) => event.eventAction === "registration")?.eventDate ?? NaN);
    if (!Number.isNaN(date.getTime())) registered = date;
  } catch {
    // The registry did not answer. That says nothing about the company.
  }
  const days = registered && Math.floor((today - registered) / DAY);
  const note = registered
    ? `${name} was registered on ${registered.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}, ${days} days ago.`
    : `No public registration date was found for ${name}.`;
  return { ok: true, case: { ...current, domain: { name, note, isNew: registered !== null && days < NEW_DOMAIN_DAYS } } };
}

// ------------------------------------------------- where the case stands

function writeMessage(open, isFollowUp) {
  const start = isFollowUp
    ? "Thank you for your reply. I still need a clear answer to this before I go ahead:"
    : "Hello, I am interested in this internship. Before I apply, could you tell me:";
  return [start, ...Object.values(open).map((text, index) => `${index + 1}. ${text}`), "Thank you."].join("\n");
}

/** Work out the answers, the open questions, the next message and the status. Changes nothing. */
export function describe(current) {
  const answers = fourAnswers(current.facts, current.freeHours);
  const open = Object.fromEntries(answers.filter((answer) => answer.ask).map((answer) => [answer.question, answer.ask]));
  if (current.domain?.isNew) open.domain = "Your web domain is new. Where can I read about the company's earlier work?";
  for (const { notes, money } of current.replies) {
    for (const [question, note] of Object.entries(notes)) {
      // "It is free, only pay for the ID card" does not settle the cost question.
      if (note.verdict === "answered" && !(money && question === "cost")) delete open[question];
    }
  }
  const count = Object.keys(open).length;
  const rounds = current.replies.length;
  const latest = current.replies.at(-1);
  const questions = count === 1 ? "1 question is" : `${count} questions are`;
  let status = "waiting";
  let summary = `${questions} open. Read the message, change it if you like, and send it yourself.`;
  if (current.replies.some((reply) => reply.money)) {
    status = "stop";
    summary = "The reply asks you to pay. Do not pay, and do not share documents.";
  } else if (count === 0) {
    status = "done";
    summary = current.replies.some((reply) => reply.caution)
      ? "Every question has an answer, but a reply also has a line about money. Read that line with care."
      : rounds
      ? "Every question has an answer. Keep these replies, and check that they match the offer letter."
      : "The listing answers all four questions. Check the company yourself before you apply.";
  } else if (rounds >= MAX_ROUNDS) {
    status = "stop";
    summary = `${MAX_ROUNDS} replies and still no clear answer. Think about spending your time on another listing.`;
  } else if (Object.values(latest?.notes ?? {}).some((note) => note.verdict === "contradicts")) {
    summary = "The reply does not match the listing. Ask which one is right.";
  } else if (answers.some((answer) => answer.code === "fee_found")) {
    summary = "The listing asks you for money. Do not pay. Send the questions first.";
  } else if (rounds) {
    summary = latest.caution
      ? "The reply has a line about money. Read it with care before you do anything."
      : `${questions} still open. Send the follow-up below.`;
  }
  return { answers, open, status, summary, message: status === "waiting" ? writeMessage(open, rounds > 0) : "" };
}

// ------------------------------------------------ text from the chat

/**
 * Copy pasted text out of the visitor's own chat messages, from the given first words to the
 * end of that message. The model only points at the text. In a test run, a model that could
 * pass the text itself invented a reply from the company.
 */
export function copyFromVisitor(messages, firstWords) {
  const start = firstWords.trim();
  if (start.length < 3) return refuse("Give the first words of the text.");
  for (const message of [...messages].reverse()) {
    if (!message.includes(start)) continue;
    // site.js marks the line breaks in pasted text with this sign.
    const lines = message.split(/\s*⏎\s*/);
    const pointed = Math.max(lines.findIndex((line) => line.includes(start)), 0);
    // Models tend to skip a first line such as "Company: ...", so keep the lines above it,
    // except the visitor's own lead-in, such as "Check this listing:".
    const above = lines.slice(0, pointed).filter((line, index) => index > 0 || !line.trim().endsWith(":"));
    const first = pointed === 0 ? lines[0].slice(Math.max(lines[0].indexOf(start), 0)) : lines[pointed];
    return { ok: true, text: [...above, first, ...lines.slice(pointed + 1)].join("\n") };
  }
  return refuse("Those words are not in the visitor's messages. Ask the visitor to paste the text. Never write it yourself.");
}

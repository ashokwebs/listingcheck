// The page. Its buttons and the assistant call the same methods on App.page, so both follow
// the same checks. All text goes in through textContent, so a pasted listing can never add HTML.
import { addReply, describe, domainsIn, judgeReply, lookUpDomain, reportFacts, startCase } from "./case.js";
import { EXAMPLES } from "./examples.js";

const NAMES = { company: "Who is behind it", cost: "What it costs", pay: "What it pays", time: "Your time", domain: "New web domain" };
const VERDICT_WORDS = { answered: "Answered", avoided: "Not answered", contradicts: "Does not match the listing" };
const VERDICT_COLOURS = { answered: "clear", avoided: "ask", contradicts: "warn" };
const STRENGTH = { clear: 0, ask: 1, warn: 2 };

const $ = (id) => document.getElementById(id);

/** Make an element with text and children. */
function el(tag, { className, text, ...rest } = {}, children = []) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  Object.assign(node, rest);
  node.append(...children);
  return node;
}

export class App {
  static page = new App();

  constructor() {
    this.case = null;
    this.history = [];
    $("listing-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const hours = $("hours").value;
      this.say(this.checkListing($("listing").value, hours === "" ? null : Number(hours)), "listing-error");
      if (this.case) $("case-heading").focus();
    });
    $("reply-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const result = this.addReply($("reply").value);
      this.say(result, "reply-error");
      if (result.ok) $("case-heading").focus();
    });
    $("copy").addEventListener("click", () => this.copyMessage());
    $("undo").addEventListener("click", () => this.undo());
    $("look-up").addEventListener("click", async () => {
      $("look-up").disabled = true;
      const result = await this.lookUpDomain(domainsIn(this.case)[0]);
      $("look-up").disabled = false;
      this.say(result, "reply-error");
    });
    for (const example of EXAMPLES) {
      const button = el("button", { type: "button", className: "plain", text: example.title });
      button.addEventListener("click", () => {
        $("listing").value = example.listing;
        $("hours").value = String(example.freeHours);
      });
      $("examples").append(button);
    }
    this.render();
  }

  // ------------------------------------------- what the page and the assistant can do

  checkListing(text, freeHours = null) {
    const result = startCase(text, freeHours);
    if (!result.ok) return result;
    // Show the text that was checked, whoever sent it.
    $("listing").value = result.case.listing;
    $("hours").value = freeHours === null ? "" : String(freeHours);
    return this.save(result);
  }

  addReply(text) {
    if (!this.case) return { ok: false, reason: "Check a listing first." };
    const result = addReply(this.case, text);
    if (result.ok) $("reply").value = "";
    return this.save(result);
  }

  reportFacts(facts) {
    return this.case ? this.save(reportFacts(this.case, facts)) : { ok: false, reason: "Check a listing first." };
  }

  judgeReply(verdicts, moneyRequest) {
    return this.case ? this.save(judgeReply(this.case, verdicts, moneyRequest)) : { ok: false, reason: "Check a listing first." };
  }

  async lookUpDomain(domain) {
    if (!this.case) return { ok: false, reason: "Check a listing first." };
    const asked = this.case;
    const result = await lookUpDomain(asked, domain);
    if (this.case !== asked) return { ok: false, reason: "The case changed during the look-up. Look it up again." };
    return this.save(result);
  }

  /** Go back one step. Every change on this page can be undone. */
  undo() {
    if (!this.history.length) return;
    this.case = this.history.pop();
    this.render();
    $("undo-status").textContent = "Undone.";
  }

  /** What the case holds now, as plain data. */
  getState() {
    if (!this.case) return { hasListing: false };
    const { answers, open, status, summary, message } = describe(this.case);
    return structuredClone({
      hasListing: true,
      listing: this.case.listing,
      freeHoursAWeek: this.case.freeHours,
      answers: answers.map(({ question, label, explanation, evidence }) => ({ question, label, explanation, quotes: evidence.map((fact) => fact.quote) })),
      openQuestions: open,
      webDomains: domainsIn(this.case),
      domainRecord: this.case.domain?.note ?? "not looked up",
      replies: this.case.replies.map(({ text, notes, money, caution, judged }) => ({ text, notes, asksForMoney: money, moneyLineToRead: caution, judgedByAssistant: Boolean(judged) })),
      status,
      summary,
      messageToSend: message,
    });
  }

  save(result) {
    if (!result.ok) return result;
    this.history.push(this.case);
    this.case = result.case;
    this.render();
    return { ok: true, ...(result.results && { results: result.results }), state: this.getState() };
  }

  // ------------------------------------------------------------------------- drawing

  say(result, id) {
    $(id).textContent = result.ok ? "" : result.reason;
  }

  async copyMessage() {
    try {
      await navigator.clipboard.writeText($("message").value);
      $("copy-status").textContent = "Copied. You send it yourself.";
    } catch {
      $("copy-status").textContent = "Copying is blocked here. Select the text instead.";
    }
  }

  render() {
    $("undo").hidden = this.history.length === 0;
    $("undo-status").textContent = "";
    $("result").hidden = !this.case;
    if (!this.case) return;
    const view = describe(this.case);
    const { replies, domain } = this.case;

    $("case").className = `case ${view.status}`;
    $("case-heading").textContent = replies.length ? `After reply ${replies.length}` : "What to do next";
    $("summary").textContent = view.summary;
    const company = domainsIn(this.case)[0];
    $("domain-note").textContent = domain?.note ?? "";
    $("look-up").hidden = Boolean(domain) || !company;
    $("look-up").textContent = `Look up when ${company} was registered`;
    this.drawReplies(replies);
    $("ask-listing").hidden = replies.length > 0;
    $("ask-reply").hidden = !replies.length || Boolean(replies.at(-1).judged);

    $("exchange").hidden = view.status !== "waiting";
    if ($("message").dataset.from !== view.message) {
      $("message").value = view.message;
      $("message").dataset.from = view.message;
      $("copy-status").textContent = "";
    }
    this.drawReplyExamples();
    $("answers").replaceChildren(...view.answers.map((answer) => this.answerItem(answer)));
    this.drawMarkedListing(view.answers);
  }

  drawReplies(replies) {
    $("replies").replaceChildren(...replies.map((reply, index) => {
      const lines = Object.entries(reply.notes)
        .filter(([question]) => !(reply.money && question === "cost"))
        .map(([question, note]) => this.noteItem(NAMES[question], VERDICT_WORDS[note.verdict], note.quote, VERDICT_COLOURS[note.verdict]));
      if (reply.money) lines.unshift(this.noteItem("Payment", "Asks you to pay", reply.money.quote, "warn"));
      else if (reply.caution) lines.unshift(this.noteItem("Payment", "Read this line about money", reply.caution, "ask"));
      const reader = reply.judged ? "Read by the fixed rules and the assistant." : "Read by the fixed rules only. They miss some wording, so read the reply yourself or ask the assistant to judge it.";
      const item = el("li", {}, [el("h3", { text: `Reply ${index + 1}` }), el("ul", { className: "verdicts" }, lines), el("p", { className: "note", text: reader })]);
      item.append(el("details", {}, [el("summary", { text: "Full reply" }), el("p", { className: "listing-text", text: reply.text })]));
      return item;
    }));
  }

  noteItem(name, words, quote, colour) {
    const item = el("li", {}, [el("strong", { text: `${name}: ` }), words]);
    if (quote) item.append(el("blockquote", { className: colour, text: quote }));
    return item;
  }

  drawReplyExamples() {
    const example = EXAMPLES.find((item) => item.listing === this.case.listing);
    $("reply-examples").replaceChildren(...(example?.replies ?? []).map((reply) => {
      const button = el("button", { type: "button", className: "plain", text: reply.title });
      button.addEventListener("click", () => { $("reply").value = reply.text; });
      return button;
    }));
    $("reply-examples-label").hidden = !example;
  }

  answerItem(answer) {
    const quotes = [...new Set(answer.evidence.map((fact) => fact.quote))];
    return el("li", { className: "answer" }, [
      el("div", { className: "answer-top" }, [el("h3", { text: answer.title }), el("span", { className: `result ${answer.level}`, text: answer.label })]),
      el("p", { text: answer.explanation }),
      ...quotes.map((quote) => el("blockquote", { className: answer.level, text: quote })),
      el("dl", {}, answer.details.map(({ name, value }) => el("div", {}, [el("dt", { text: name }), el("dd", { text: value })]))),
      el("p", { className: "advice", text: answer.advice }),
    ]);
  }

  /** Show the listing with the lines that the answers use. */
  drawMarkedListing(answers) {
    const listing = this.case.listing;
    const marks = answers.flatMap((answer) => answer.evidence.map((fact) => {
      const start = listing.indexOf(fact.quote);
      // A "no fee" line next to a fee is a question. It does not ask for money itself.
      const level = answer.level === "warn" && fact.field === "no_fee" ? "ask" : answer.level;
      return { start, end: start + fact.quote.length, level };
    }));
    const edges = [...new Set([0, listing.length, ...marks.flatMap((mark) => [mark.start, mark.end])])].sort((a, b) => a - b);
    const pieces = edges.slice(0, -1).map((start, index) => {
      const text = listing.slice(start, edges[index + 1]);
      const over = marks.filter((mark) => mark.start <= start && mark.end >= edges[index + 1]);
      const strongest = over.sort((a, b) => STRENGTH[b.level] - STRENGTH[a.level])[0];
      return strongest ? el("mark", { className: strongest.level, text }) : text;
    });
    $("marked-listing").replaceChildren(...pieces);
  }
}

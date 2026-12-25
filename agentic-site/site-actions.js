// The operations the assistant can use. Each one calls the same App.page method as the page's
// own buttons, and every change can be undone with the page's Undo button.
import { FIELDS, VERDICTS, copyFromVisitor } from "./js/case.js";
import { App } from "./js/page.js";

const TEXT = (description, maxLength = 400) => ({ type: "string", maxLength, description });
const OBJECT = (properties, required = Object.keys(properties)) => ({ type: "object", additionalProperties: false, properties, required });

const FIRST_WORDS = TEXT("The first 3 to 6 words of the pasted text, copied exactly from the visitor's message. Leave out the visitor's own words before it. The page copies the rest.", 120);

/** Run a step on text that the visitor pasted in the chat. */
function withPastedText(firstWords, step) {
  const messages = [...document.querySelectorAll("#ns-msgs .ns-msg.user")].map((message) => message.textContent);
  const copied = copyFromVisitor(messages, firstWords);
  return copied.ok ? step(copied.text) : copied;
}

const ACTIONS = [
  {
    name: "get_case",
    description: "Read the listing, the four answers, the open questions, the replies and the next message. Call it in each turn that needs them, because the visitor can also use the page.",
    effect: "read",
    inputSchema: OBJECT({}),
    execute: () => App.page.getState(),
  },
  {
    name: "check_listing",
    description: "Check a new internship listing with fixed rules and show it on the page. Call it when the visitor pasted a listing in the chat. It starts a new case. Afterwards, call website_report_facts if the listing states a fact that the answers missed, and website_look_up_domain if webDomains is not empty.",
    effect: "write",
    inputSchema: OBJECT({
      firstWords: FIRST_WORDS,
      freeHoursAWeek: { type: "integer", minimum: 0, maximum: 168, description: "Hours the student has free each week, if they said so." },
    }, ["firstWords"]),
    execute: ({ firstWords, freeHoursAWeek }) => withPastedText(firstWords, (text) => App.page.checkListing(text, freeHoursAWeek ?? null)),
  },
  {
    name: "report_facts",
    description: "Add facts from the listing that the fixed rules missed. Use fee only for money the student pays. The site refuses a quote that is not in the listing.",
    effect: "write",
    inputSchema: OBJECT({
      facts: {
        type: "array", minItems: 1, maxItems: 8,
        items: OBJECT({
          field: { type: "string", enum: FIELDS, description: "What the fact is about." },
          value: TEXT("The short fact, using words from the quote.", 120),
          quote: TEXT("One full line of the listing, copied exactly."),
        }),
      },
    }),
    execute: ({ facts }) => App.page.reportFacts(facts),
  },
  {
    name: "look_up_domain",
    description: "Ask the public domain registry when a company's web domain was registered. Only a domain in webDomains works. Sends that domain name to rdap.org.",
    effect: "write",
    inputSchema: OBJECT({ domain: TEXT("A domain from webDomains.", 200) }),
    execute: ({ domain }) => App.page.lookUpDomain(domain),
  },
  {
    name: "add_reply",
    description: "Add a company's reply that the visitor pasted in the chat. Never call it for a reply that is already on the page.",
    effect: "write",
    inputSchema: OBJECT({ firstWords: FIRST_WORDS }),
    execute: ({ firstWords }) => withPastedText(firstWords, (text) => App.page.addReply(text)),
  },
  {
    name: "judge_reply",
    description: "Judge the latest reply. Give one verdict for each name in its notes. answered: it settles the main point with a specific fact. pay needs an amount or a plain statement that it is unpaid, time needs a number of hours or days, cost needs a plain statement that nothing is paid, company needs a name with a website. avoided: vague, off the subject or missing. contradicts: it differs from the listing. The site refuses a quote that is not in the reply.",
    effect: "write",
    inputSchema: OBJECT({
      verdicts: {
        type: "array", maxItems: 5,
        items: OBJECT({
          question: { type: "string", enum: ["company", "cost", "pay", "time", "domain"], description: "A name in the reply's notes." },
          verdict: { type: "string", enum: VERDICTS, description: "How the reply treats it." },
          quote: TEXT("The shortest part of the reply that shows it, copied exactly. Empty for avoided."),
        }),
      },
      moneyRequest: TEXT("The exact words that ask the student to pay, deposit, recharge, buy or transfer anything, even if refundable or paid to a partner. Empty if there are none. Money the company pays the student does not count."),
    }),
    execute: ({ verdicts, moneyRequest }) => App.page.judgeReply(verdicts, moneyRequest),
  },
];

export function registerActions(actions) {
  for (const action of ACTIONS) actions.register(action);
}

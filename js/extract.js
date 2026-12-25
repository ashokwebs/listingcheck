// Step 1: find facts in a listing or a reply with fixed patterns. No language model.
// This is the browser version of backend/app/extract.py, and tests/parity.test.mjs checks
// that both give the same facts. Every fact keeps the exact line that says it.

const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad\u0000-\u0008\u000b-\u001f\u007f]/g;
const SENTENCE_END = /(?<=[.!?])\s+(?=[A-Z0-9])/g;
const SHORT_FORMS = ["rs.", "pvt.", "ltd.", "no.", "approx.", "e.g.", "i.e."];

/** Remove invisible characters that could hide or reverse words. */
export function cleanText(text) {
  return text.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ").replace(INVISIBLE, "").trim();
}

/** Split into lines, then sentences. Each piece is an exact part of the text. */
export function splitLines(text) {
  const pieces = [];
  for (const line of text.split("\n")) {
    let start = 0;
    for (const gap of line.matchAll(SENTENCE_END)) {
      const before = line.slice(start, gap.index);
      if (SHORT_FORMS.some((form) => before.toLowerCase().endsWith(form))) continue; // "Rs. 500"
      pieces.push(before.trim());
      start = gap.index + gap[0].length;
    }
    pieces.push(line.slice(start).trim());
  }
  return pieces.filter(Boolean);
}

const re = (source, flags = "i") => new RegExp(source, flags);
const first = (pattern, line) => pattern.exec(line)?.[0];

// ------------------------------------------------------------------ cost

const NUMBER = String.raw`\d[\d,]{0,11}`;
const MONEY = String.raw`(?:(?:rs\.?|inr|₹)\s*${NUMBER}k?|\b${NUMBER}\s*(?:rupees|rs\b|inr\b|/-))`;
const MONEY_RANGE = MONEY + String.raw`(?:\s*(?:-|–|to)\s*(?:rs\.?|inr|₹)?\s*${NUMBER}k?)?`;
const ANY_MONEY = re(MONEY);
const ANY_RANGE = re(MONEY_RANGE);

// Phrases that say there is no fee. They are removed before looking for a fee,
// so "No registration fee, only a deposit of Rs 999" is still caught.
const OTHER_WORD = String.raw`(?:(?!(?:but|only|however|just|except|pay|paying)\b)\w+[\s/,-]+)`;
const NO_FEE_TEXT = [
  String.raw`\b(?:no|zero|without)\s+${OTHER_WORD}{0,4}(?:fees?|charges|deposits?|payments?)\b`,
  String.raw`\bno\s+(?:extra\s+|hidden\s+)?costs?\b`,
  String.raw`\b(?:do|does|will)(?:\s+not|n't)\s+(?:charge|take|collect|ask)\b.{0,30}?\b(?:fees?|payments?|money|deposits?|anything|charges)\b`,
  String.raw`(?:\bnot|\bnever|n't)\s+(?:be\s+asked|have|need|required)\s+to\s+pay(?!\s+(?:more|extra))\b`,
  String.raw`\bnever\s+(?:charge|take|collect|ask)\b.{0,30}?\b(?:fees?|payments?|money|deposits?|anything|charges)\b`,
  String.raw`\bcharge\s+nothing\b|\bno\s+money\b|\b(?:not|never)\s+charged\b|\b(?:applying|joining)\s+is\s+free\b`,
  String.raw`\bfree\s+of\s+(?:cost|charge)\b|\b100%\s+free\b|\bfree\s+to\s+(?:join|apply)\b`,
  String.raw`\bfees?\s*[:-]\s*(?:nil|none|no|zero|0|free)\b`,
  String.raw`\bfees?\s+(?:is\s+|are\s+|has\s+been\s+)?waived\b(?!\s+for)`,
].join("|");
export const NO_FEE = re(NO_FEE_TEXT);

const FEE_NAME = re(
  String.raw`\b(?:registration|application|enrol?ment|processing|onboarding|joining|training|tuition|course|program(?:me)?|certificat(?:e|ion)|exam(?:ination)?|security|caution|refundable|admission|seat|kit|documentation|verification|interview)\s+(?:\w+\s+)?(?:fees?|charges?|deposit|amount|cost)\b`
  + String.raw`|\b(?:fees?|deposit)\s*(?:of|is|:|-)\s*${MONEY}`,
);
const PRICE_LABEL = re(String.raw`\b(?:registration|enrol?ment|admission|certificate|course|training|tuition|price)\s*(?:is\b|:|-)\s*(?:only\s+)?${MONEY}`);
const STUDENT_PAYS = re(
  String.raw`\b(?:pay|transfer|send|remit|deposit|invest|buy|purchase|book)\b.{0,60}?${MONEY}`
  + String.raw`|\b(?:(?:make|complete|submit)\s+(?:the\s+|a\s+)?payment|contribution|charge|token)\s+of\s+${MONEY}`
  + String.raw`|\b(?:subscription|membership)\b.{0,20}?${MONEY}`
  + String.raw`|\b(?:students|interns|candidates)\s+(?:are|will\s+be)\s+charged\b.{0,20}?${MONEY}`,
);
const COMPANY_COVERS = /\b(?:we|company|employer)\s+(?:will\s+)?(?:reimburse|cover|bear)\b/i;
const COMPANY_PAYS = /\b(?:we|company|employer)(?:'ll|’ll)?\s+(?:will\s+|also\s+|can\s+)?(?:pay|provide|give|offer)\b/i;
const ITEM_FOR_SALE = re(String.raw`\b(?:certificate|training|course|kit|portal|access|lor)\b.{0,60}?\b(?:for|at|costs?)\s+(?:only\s+|just\s+)?${MONEY}`);
const MONEY_DUE = re(String.raw`${MONEY}.{0,40}?\b(?:payable|to\s+be\s+paid|refundable|is\s+collected|is\s+received)\b`);
const UNCLEAR_FEE = /\bpaid\s+(?:training|certificat\w+|course|workshop|bootcamp)\b|\bfee\s+(?:structure|details)\b|\b(?:fees?|charges)\s+(?:may\s+|will\s+)?(?:apply|applicable|be\s+informed)\b/i;
const PAY_WORD = /\b(?:stipend|salary|remuneration|honorarium)\b/i;
const PAY_LABEL = /^\s*pay\s*[:-]/i; // "Pay: Rs 500 per day" is about earning
const FREE_GIFT = re(String.raw`\bworth\s+${MONEY}`);

function isFeeLine(line) {
  const rest = line.replace(re(NO_FEE_TEXT, "gi"), " ");
  if (COMPANY_COVERS.test(rest)) return false;
  if (FEE_NAME.test(rest) || PRICE_LABEL.test(rest)) return true;
  if (PAY_WORD.test(rest) || PAY_LABEL.test(rest) || COMPANY_PAYS.test(rest)) return false; // money for the student
  return STUDENT_PAYS.test(rest) || ITEM_FOR_SALE.test(rest) || MONEY_DUE.test(rest);
}

function findCost(line) {
  const facts = [];
  const free = first(NO_FEE, line);
  if (free) facts.push({ field: "no_fee", value: free, quote: line });
  if (isFeeLine(line)) {
    facts.push({ field: "fee", value: first(ANY_MONEY, line) ?? "amount not given", quote: line });
  } else {
    // "We reimburse your exam fee" may still mean that the student pays first.
    const unclear = first(UNCLEAR_FEE, line) ?? (COMPANY_COVERS.test(line) ? first(FEE_NAME, line) : undefined);
    if (unclear) facts.push({ field: "possible_fee", value: unclear, quote: line });
  }
  return facts;
}

/** Money that is neither a known fee nor known pay becomes a question, not silence. */
function findUnexplainedMoney(line) {
  const amount = first(ANY_MONEY, line);
  return amount && !FREE_GIFT.test(line) ? [{ field: "possible_fee", value: amount, quote: line }] : [];
}

// ------------------------------------------------------------------- pay

const UNPAID = /\bunpaid\b|\b(?:no|without(?:\s+any)?)\s+stipend\b|\bwithout\s+pay\b|\bstipend\s*(?:is\s+|[:-]\s*)?(?:nil|none|no\b|0\b|not\s+(?:provided|given|available|offered|applicable))|\bnot\s+(?:come\s+with|include|offer|provide)\s+(?:a\s+|any\s+)?stipend\b/i;
const EARNING_WORD = /\b(?:stipend|salary|remuneration|honorarium|pay|paid|earn)\b/i;
const A_MONTH = String.raw`\s*(?:/-\s*)?(?:(?:/|per|a|every|p\.?)\s*(?:month|m\b|day\b)|monthly\b)`;
// Amounts without "Rs": "Stipend: 9000", "5k to 10k", "7000 a month"
const BARE_AMOUNT = re(String.raw`\bstipend\D{0,15}(\d[\d,]{2,})|\b(\d{1,3}k(?:\s*(?:-|–|to)\s*\d{1,3}k)?)\b|\b(\d[\d,]{2,7})${A_MONTH}`);
const MONEY_A_MONTH = re(MONEY_RANGE + A_MONTH);
const PAY_CONDITION = /\bup\s*to\b|\bcommission\b|\bperformance\b|\bincentives?\b|\bper\s+(?:sale|referral|article|task)\b|\bdepend(?:s|ing)\b/i;
const LATER_JOB = /\b(?:ppo|lpa|ctc)\b/i;
const VAGUE_PAY = /\b(?:stipend|salary|remuneration|honorarium)\b|\bpaid\s+internship\b/i;

function findPay(line) {
  if (isFeeLine(line)) return [];
  const unpaid = first(UNPAID, line);
  if (unpaid) return [{ field: "unpaid", value: unpaid, quote: line }];
  if (LATER_JOB.test(line) && !PAY_WORD.test(line)) return []; // a later job is not internship pay
  const amount = first(ANY_RANGE, line);
  const bare = BARE_AMOUNT.exec(line);
  if ((EARNING_WORD.test(line) && (amount || bare)) || MONEY_A_MONTH.test(line)) {
    const value = amount ?? bare.slice(1).find(Boolean);
    return [{ field: PAY_CONDITION.test(line) ? "pay_condition" : "pay_amount", value, quote: line }];
  }
  const vague = first(VAGUE_PAY, line);
  return vague ? [{ field: "pay_vague", value: vague, quote: line }] : [];
}

/** Whether a line names an amount, for checking a claim that came from the model. */
export const amountIn = (line) => first(ANY_RANGE, line);

// ------------------------------------------------------------------ time

const NUMBER_WORDS = { ten: "10", twelve: "12", fifteen: "15", twenty: "20", thirty: "30", forty: "40" };
const COUNT = String.raw`((?:\d{1,3}|${Object.keys(NUMBER_WORDS).join("|")})(?:\s*(?:-|–|to|and)\s*\d{1,3})?)`;
const HOURS = String.raw`\b${COUNT}\s*\+?\s*(?:or\s+more\s+)?(?:hours?|hrs?)`;
const HOURS_WEEK = re(
  String.raw`${HOURS}\s*(?:/|per|a|each|every|in\s+a)?\s*(?:weekly|week|wk)\b`
  + String.raw`|\bweekly\s*:?\s*${HOURS}`
  + String.raw`|\bhours\s*[:-]\s*${COUNT}\s*(?:/|per|a|each|every)\s*week\b`,
);
const HOURS_DAY = re(String.raw`${HOURS}\s*(?:/|per|a|each|every)?\s*(?:daily|day)\b|\bdaily\s*:?\s*${HOURS}`);
const DAYS_WEEK = /\b(?:days\s*[:-]\s*)?([1-7])\s*(?:days?\s*)?(?:\/|per|a|each|every|in\s+a)\s*week\b/i;
const HOURS_UNCLEAR = /\bfull[- ]time\b(?!\s+(?:offer|job|role))|\bpart[- ]time\b|\bown\s+pace\b|\bflexible\b|\b\d{1,2}(?::\d\d)?\s*[ap]m\s*(?:-|–|to)\s*\d{1,2}(?::\d\d)?\s*[ap]m\b/i;
const LENGTH = /(?<!first )(?<!last )\b(?:\d{1,2}|one|two|three|four|five|six|eight)[\s-]*(?:months?|weeks?)\b(?!\s+of\s+(?:paid\s+)?training)|(?<=duration)\s*[:-]\s*\d{1,3}\s*days\b/i;
const LOCATION_LABEL = /^(?:location|place)\s*[:-]\s*(.{2,60})$/i;
const PLACE = /\b(?:remote(?:ly)?|work\s+from\s+home|wfh|from\s+home|on-?site|hybrid|online|virtual|[A-Z][a-z]+\s+office)\b/;

/** The hours in a match, with a number word changed to digits. */
function hoursValue(match) {
  const value = match.slice(1).find(Boolean);
  return NUMBER_WORDS[value.toLowerCase()] ?? value;
}

/** The weekly hours a line names, or undefined. */
export function weeklyHours(line) {
  const match = HOURS_WEEK.exec(line);
  return match ? hoursValue(match) : undefined;
}

function findTime(line) {
  const facts = [];
  const add = (field, value) => facts.push({ field, value, quote: line });
  const week = HOURS_WEEK.exec(line);
  const day = HOURS_DAY.exec(line);
  const days = DAYS_WEEK.exec(line);
  if (week) add("hours_week", hoursValue(week));
  if (day) add("hours_day", hoursValue(day));
  if (days) add("days_week", days[1]);
  if (!week && HOURS_UNCLEAR.test(line)) add("hours_unclear", first(HOURS_UNCLEAR, line));
  const length = first(LENGTH, line);
  if (length) add("length", length.replace(/^[ :-]+|[ :-]+$/g, ""));
  const place = LOCATION_LABEL.exec(line)?.[1] ?? first(PLACE, line);
  if (place) add("place", place);
  return facts;
}

// --------------------------------------------------------------- company

const EMAIL_TEXT = String.raw`[\w.+-]{1,64}@(?:[a-z0-9-]{1,63}\.){1,4}[a-z]{2,10}`;
const WEBSITE_TEXT = String.raw`https?://[^\s<>"')|]{3,300}`
  + String.raw`|\b(?:[a-z0-9-]{1,63}\.){1,4}(?:com|in|org|net|io|co|ai|dev|tech|edu|info|online|site|xyz|app|example)\b(?:/[^\s<>"')|]{0,200})?`;
const NOT_WEBSITES = new Set(["asp.net", "vb.net", "ado.net", "socket.io"]);

/** "company" becomes "[cC][oO]...", so one part of a pattern can ignore upper and lower case. */
const anyCase = (word) => word.replace(/[a-z]/g, (letter) => `[${letter}${letter.toUpperCase()}]`);
const anyOf = (...words) => `(?:${words.map(anyCase).join("|")})`;

const NAME = String.raw`[A-Z][\w'’]*(?:\s+(?:&\s+)?[A-Z][\w'’]*){0,4}`;
const ORG_WORD = String.raw`(?:Labs?|Technologies|Systems|Software|Solutions|Foundation|Academy|Institute|Council|Media|Edutech|Analytics|Robotics|Studios?|Skills|Pvt\.?\s*Ltd|Private\s+Limited|LLP|Ltd|Limited|Inc)`;
const COMPANY_NAMES = [
  String.raw`^${anyOf("company", "organisation", "organization", "employer")}(?:\s+${anyCase("name")})?\s*[:-]\s*(${NAME})`,
  String.raw`\b((?:[A-Z][\w'’]*\s+){1,3}?${ORG_WORD})\b`,
  String.raw`\b(${NAME})\s+(?:is\s+|are\s+)?(?:hiring|looking\s+for|offering|needs|invites|seeks)\b`,
  String.raw`\b${anyOf("intern", "internship", "opportunity", "selected", "shortlisted")}\s+(?:with|at|by|from)\s+(?:the\s+)?(${NAME})`,
  String.raw`\b${anyCase("hiring")}\b.{0,40}\bfor\s+(${NAME})`,
  String.raw`\bthe\s+([A-Z]\w*(?:\s+[A-Z]\w*)+)\s+internship\b`,
].map((source) => re(source, ""));
const NOT_NAMES = new Set(["We", "This", "Our", "The", "Urgent", "It", "I", "You", "Hi", "Selected", "Candidates"]);

function findCompany(line) {
  const facts = [...line.matchAll(re(EMAIL_TEXT, "gi"))].map((match) => ({ field: "email", value: match[0], quote: line }));
  for (const match of line.replace(re(EMAIL_TEXT, "gi"), " ").matchAll(re(WEBSITE_TEXT, "gi"))) {
    const site = match[0].replace(/[.,;:!?]+$/, "");
    if (!NOT_WEBSITES.has(site.toLowerCase())) facts.push({ field: "website", value: site, quote: line });
  }
  return facts;
}

/** Try the clearest pattern on every line first, then the next pattern. */
function findCompanyName(lines) {
  for (const pattern of COMPANY_NAMES) {
    for (const line of lines) {
      const name = (pattern.exec(line)?.[1] ?? "").replace(/^The /, "");
      if (name && !NOT_NAMES.has(name.split(/\s+/)[0])) return [{ field: "company", value: name, quote: line }];
    }
  }
  return [];
}

/** Every fact the fixed patterns find in a text. */
export function extractFacts(text) {
  const lines = splitLines(text);
  const facts = findCompanyName(lines);
  for (const line of lines) {
    const money = [...findCost(line), ...findPay(line)];
    if (money.every((fact) => fact.field === "no_fee")) money.push(...findUnexplainedMoney(line));
    facts.push(...money, ...findTime(line), ...findCompany(line));
  }
  return facts;
}

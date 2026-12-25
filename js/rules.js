// Step 2: turn facts into four answers. The browser version of backend/app/rules.py.
// No rule says "safe" or "scam". Each one says what the listing says, what is missing,
// and what the student can ask.

const NOT_STATED = "Not stated";
const pick = (facts, ...fields) => facts.filter((fact) => fields.includes(fact.field));
const firstValue = (facts, field) => pick(facts, field)[0]?.value ?? NOT_STATED;
const unique = (values) => [...new Set(values)];

export const FREE_EMAIL = new Set([
  "gmail.com", "yahoo.com", "yahoo.co.in", "yahoo.in", "outlook.com", "hotmail.com",
  "rediffmail.com", "proton.me", "protonmail.com", "icloud.com", "live.com", "zohomail.in",
]);
// Links that anyone can create. They do not show who the company is.
export const SHARED_SITES = new Set([
  "forms.gle", "google.com", "wa.me", "whatsapp.com", "t.me", "telegram.me", "bit.ly", "tinyurl.com",
  "linkedin.com", "instagram.com", "facebook.com", "youtube.com", "internshala.com", "unstop.com",
  "naukri.com", "indeed.com", "typeform.com", "airtable.com", "notion.site", "linktr.ee",
]);
const TWO_PART_ENDINGS = new Set(["co.in", "ac.in", "org.in", "net.in", "edu.in", "gov.in", "co.uk", "ac.uk", "com.au"]);

/** "https://careers.abc.co.in/jobs" and "hr@abc.co.in" both become "abc.co.in". */
export function mainDomain(address) {
  let host;
  if (address.includes("@") && !address.includes("://")) {
    host = address.slice(address.lastIndexOf("@") + 1);
  } else {
    try {
      host = new URL(address.includes("://") ? address : `https://${address}`).hostname;
    } catch {
      return "";
    }
  }
  const parts = host.toLowerCase().replace(/^\.+|\.+$/g, "").split(".");
  return parts.slice(TWO_PART_ENDINGS.has(parts.slice(-2).join(".")) ? -3 : -2).join(".");
}

function nameMatchesDomain(name, domain) {
  const words = name.toLowerCase().replace(/\b(?:pvt|private|ltd|limited|llp|inc)\b\.?/g, " ").match(/[a-z0-9]+/g) ?? [];
  const label = domain.split(".")[0].replaceAll("-", "");
  if (!words.length || !label) return false;
  const joined = words.join("");
  const initials = words.map((word) => word[0]).join("");
  return label.includes(joined) || joined.includes(label)
    || (words[0].length >= 4 && label.includes(words[0]))
    || (initials.length >= 3 && initials === label);
}

function checkCost(facts) {
  const fees = pick(facts, "fee");
  const unclear = pick(facts, "possible_fee");
  const noFee = pick(facts, "no_fee");
  const answer = { question: "cost", title: "What does it cost me?", details: [] };
  if (fees.length) {
    return {
      ...answer, code: "fee_found", label: "Fee found", level: "warn",
      explanation: "The listing asks the student for money." + (noFee.length ? " It also has a line that says there is no fee." : ""),
      advice: "Do not pay. Ask why the money is needed.",
      ask: "Your listing mentions a payment from the intern. Why is it needed, and can I join without paying?",
      details: [{ name: "Amount", value: unique(fees.map((fee) => fee.value)).join(", ") }],
      evidence: [...fees, ...noFee],
    };
  }
  if (unclear.length) {
    return {
      ...answer, code: "possible_fee", label: "Possible fee", level: "ask",
      explanation: "The listing mentions money or a paid item, but it is not clear who pays.",
      advice: "Ask who pays before you accept.",
      ask: "Does the intern have to pay for anything, including training or a certificate?",
      evidence: [...unclear, ...noFee],
    };
  }
  if (noFee.length) {
    return {
      ...answer, code: "says_no_fee", label: "Listing says no fee", level: "clear",
      explanation: "The listing says there is no fee, and no line asking for money was found.",
      advice: "Keep a copy of this line. If someone asks for money later, show it to them.",
      evidence: noFee,
    };
  }
  return {
    ...answer, code: "not_stated", label: NOT_STATED, level: "ask",
    explanation: "No line about a fee was found. That does not mean there is no fee.",
    advice: "Ask about fees before you share documents.",
    ask: "Is there any fee, deposit, paid training or paid certificate at any stage?",
    evidence: [],
  };
}

function checkCompany(facts) {
  const names = pick(facts, "company");
  const emails = pick(facts, "email");
  const isShared = (fact) => SHARED_SITES.has(mainDomain(fact.value));
  const sites = pick(facts, "website").filter((fact) => !isShared(fact));
  const sharedLinks = pick(facts, "website").filter(isShared);
  const freeEmails = emails.filter((fact) => FREE_EMAIL.has(mainDomain(fact.value)));
  const answer = {
    question: "company", title: "Who is behind it?",
    details: [
      { name: "Name", value: firstValue(names, "company") },
      { name: "Website", value: firstValue(sites, "website") },
      { name: "Email", value: firstValue(emails, "email") },
    ],
  };

  if (sites.length) {
    const domain = mainDomain(sites[0].value);
    const others = emails.filter((fact) => mainDomain(fact.value) !== domain);
    if (others.length) {
      const kind = freeEmails.includes(others[0]) ? "a free email address" : "a different domain";
      return {
        ...answer, code: "conflict", label: "Conflict", level: "ask",
        explanation: `The website is ${domain}, but the email ${others[0].value} uses ${kind}.`,
        advice: "Ask for an email from the company domain. Small companies do use free email, so this is a question, not proof.",
        ask: `Can you email me from an address that ends in ${domain}?`,
        evidence: [sites[0], ...others],
      };
    }
    if (names.length && !nameMatchesDomain(names[0].value, domain)) {
      return {
        ...answer, code: "name_differs", label: "Name differs", level: "ask",
        explanation: `The company name ${names[0].value} does not appear in the website address ${domain}.`,
        advice: "Ask how the company and the website are connected.",
        ask: `How is ${names[0].value} connected to ${domain}?`,
        evidence: [...names, sites[0]],
      };
    }
    if (names.length || emails.length) {
      const compared = [names.length && "name", emails.length && "email"].filter(Boolean).join(" and ");
      return {
        ...answer, code: "match", label: "Details match", level: "clear",
        explanation: `The ${compared} in the listing match ${domain}. This compares the details with each other. It does not check that the company is real.`,
        advice: "Open the website yourself and look for this internship there.",
        evidence: [...names, sites[0], ...emails],
      };
    }
  } else if (freeEmails.length) {
    return {
      ...answer, code: "free_email_only", label: "Free email only", level: "ask",
      explanation: `The only contact is ${freeEmails[0].value}, a free email address, and no company website is given.`,
      advice: "Ask for the company website and an email from its domain. Small companies do use free email, so this is a question, not proof.",
      ask: "What is your company website, and can you email me from the company domain?",
      evidence: [...names, ...freeEmails],
    };
  }
  if (names.length || sites.length || emails.length) {
    return {
      ...answer, code: "not_enough", label: "Not enough information", level: "ask",
      explanation: "There are too few company details to compare with each other.",
      advice: "Ask for the details that are missing.",
      ask: "What is your company name, website and official email address?",
      evidence: [...names, ...sites.slice(0, 1), ...emails, ...sharedLinks],
    };
  }
  return {
    ...answer, code: "not_stated", label: NOT_STATED, level: "ask",
    explanation: "No company name, website or email was found.",
    advice: "Do not share documents until you know who is asking.",
    ask: "Which company is this internship with, and what is its website?",
    evidence: sharedLinks,
  };
}

function checkPay(facts) {
  const fixed = pick(facts, "pay_amount");
  const conditional = pick(facts, "pay_condition");
  const unpaid = pick(facts, "unpaid");
  const vague = pick(facts, "pay_vague");
  const amounts = fixed.length ? fixed : conditional;
  const answer = { question: "pay", title: "What does it pay?", details: [{ name: "Amount", value: amounts[0]?.value ?? NOT_STATED }] };
  if (amounts.length && unpaid.length) {
    return {
      ...answer, code: "conflict", label: "Conflict", level: "ask",
      explanation: "One line gives an amount and another line says there is no pay.",
      advice: "Ask which line is correct, and for which months.",
      ask: "Your listing mentions a stipend and also an unpaid period. Which months are paid, and how much?",
      evidence: [...amounts, ...unpaid],
    };
  }
  if (fixed.length) {
    return {
      ...answer, code: "amount", label: "Amount given", level: "clear",
      explanation: "The listing gives an amount.",
      advice: "Make sure the same amount is in the offer letter.",
      evidence: fixed,
    };
  }
  if (conditional.length) {
    return {
      ...answer, code: "not_fixed", label: "Not fixed", level: "ask",
      explanation: "An amount is given, but it depends on something, so you may get less.",
      advice: "Ask for the lowest amount you will get, in writing.",
      ask: "What is the minimum fixed amount I will be paid each month?",
      evidence: [...conditional, ...vague],
    };
  }
  if (unpaid.length) {
    return {
      ...answer, code: "unpaid", label: "Unpaid", level: "ask",
      explanation: "The listing says there is no pay.",
      advice: "Decide if the learning is worth your time.",
      ask: "Is there any stipend or travel support for this internship?",
      evidence: unpaid,
    };
  }
  return {
    ...answer, code: "not_stated", label: NOT_STATED, level: "ask",
    explanation: vague.length ? "The listing talks about pay but gives no amount." : "No line about pay was found.",
    advice: "Ask for the fixed monthly amount in writing.",
    ask: "What is the fixed monthly stipend, and when is it paid?",
    evidence: vague,
  };
}

/** "15 to 25" becomes [15, 25] and "20" becomes [20, 20]. */
function numberRange(value) {
  const numbers = value.match(/\d+/g).map(Number);
  return [Math.min(...numbers), Math.max(...numbers)];
}

function checkTime(facts, freeHours) {
  const weekly = pick(facts, "hours_week");
  const daily = pick(facts, "hours_day");
  const days = pick(facts, "days_week");
  let hours = null;
  let hoursText = NOT_STATED;
  let hourLines;
  if (weekly.length) {
    hours = numberRange(weekly[0].value);
    hoursText = `${weekly[0].value} a week`;
    hourLines = weekly;
  } else if (daily.length && days.length) {
    const dayCount = Number(days[0].value);
    hours = numberRange(daily[0].value).map((count) => count * dayCount);
    hoursText = `${daily[0].value} a day x ${dayCount} days = ${unique(hours).join("-")} a week`;
    hourLines = [daily[0], days[0]];
  } else {
    hourLines = [...daily, ...pick(facts, "hours_unclear")];
    if (hourLines.length) hoursText = "No weekly number";
  }
  const answer = {
    question: "time", title: "Does it fit my time?",
    details: [
      { name: "Hours", value: hoursText },
      { name: "Length", value: firstValue(facts, "length") },
      { name: "Place", value: firstValue(facts, "place") },
    ],
    evidence: [...hourLines, ...pick(facts, "length").slice(0, 1), ...pick(facts, "place").slice(0, 1)],
  };
  if (!hours) {
    return {
      ...answer, level: "ask",
      code: hourLines.length ? "not_enough" : "not_stated",
      label: hourLines.length ? "Not enough information" : NOT_STATED,
      explanation: hourLines.length ? "The listing talks about timing but does not give the hours for a full week." : "No line about working hours was found.",
      advice: "Ask for the number of hours a week.",
      ask: "How many hours a week do you expect, and are the timings fixed?",
    };
  }
  const [low, high] = hours;
  if (freeHours === null) {
    return {
      ...answer, code: "hours_given", label: "Hours given", level: "clear",
      explanation: "Enter your free hours to compare them with this listing.",
      advice: "Count your classes, travel and exams first.",
    };
  }
  if (high <= freeHours) {
    return {
      ...answer, code: "fits", label: "Fits", level: "clear",
      explanation: `It asks for ${high} hours a week at most. You have ${freeHours} free.`,
      advice: "Nothing needed.",
    };
  }
  if (low > freeHours) {
    return {
      ...answer, code: "does_not_fit", label: "Does not fit", level: "ask",
      explanation: `It asks for at least ${low} hours a week. You have ${freeHours} free.`,
      advice: "Ask if fewer hours are possible before you apply.",
      ask: `I can give ${freeHours} hours a week during the semester. Is that enough?`,
    };
  }
  return {
    ...answer, code: "may_not_fit", label: "May not fit", level: "ask",
    explanation: `It asks for ${low} to ${high} hours a week. You have ${freeHours} free.`,
    advice: "Ask how often the higher number is expected.",
    ask: `I can give ${freeHours} hours a week. How often would you need more than that?`,
  };
}

/** The four answers, in the order the page shows them. */
export function fourAnswers(facts, freeHours = null) {
  return [checkCompany(facts), checkCost(facts), checkPay(facts), checkTime(facts, freeHours)];
}

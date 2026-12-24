"""Step 4, Rules: turn verified facts into the four answers.

Each rule is a plain function. It never says "safe" or "scam". It reports what
the listing says, what is missing, and what the student can ask.
"""

import re
from urllib.parse import urlsplit

from .models import Answer, Detail, Fact

NOT_STATED = "Not stated"


def pick(facts: list[Fact], *fields: str) -> list[Fact]:
    return [fact for fact in facts if fact.field in fields]


def first_value(facts: list[Fact], field: str) -> str:
    found = pick(facts, field)
    return found[0].value if found else NOT_STATED


# ------------------------------------------------------------------------ cost


def check_cost(facts: list[Fact]) -> Answer:
    fees, unclear, no_fee = pick(facts, "fee"), pick(facts, "possible_fee"), pick(facts, "no_fee")
    answer = {"question": "cost", "title": "What does it cost me?"}

    if fees:
        explanation = "The listing asks the student for money."
        if no_fee:
            explanation += " It also has a line that says there is no fee."
        return Answer(
            **answer, code="fee_found", label="Fee found", level="warn", explanation=explanation,
            advice="Do not pay. Ask why the money is needed.",
            ask_company="Your listing mentions a payment from the intern. Why is it needed, and can I join without paying?",
            details=[Detail(name="Amount", value=", ".join(dict.fromkeys(fee.value for fee in fees)))],
            evidence=fees + no_fee,
        )
    if unclear:
        return Answer(
            **answer, code="possible_fee", label="Possible fee", level="ask",
            explanation="The listing mentions money or a paid item, but it is not clear who pays.",
            advice="Ask who pays before you accept.",
            ask_company="Does the intern have to pay for anything, including training or a certificate?",
            evidence=unclear + no_fee,
        )
    if no_fee:
        return Answer(
            **answer, code="says_no_fee", label="Listing says no fee", level="clear",
            explanation="The listing says there is no fee, and no line asking for money was found.",
            advice="Keep a copy of this line. If someone asks for money later, show it to them.",
            evidence=no_fee,
        )
    return Answer(
        **answer, code="not_stated", label=NOT_STATED, level="ask",
        explanation="No line about a fee was found. That does not mean there is no fee.",
        advice="Ask about fees before you share documents.",
        ask_company="Is there any fee, deposit, paid training or paid certificate at any stage?",
    )


# --------------------------------------------------------------------- company

FREE_EMAIL = {
    "gmail.com", "yahoo.com", "yahoo.co.in", "yahoo.in", "outlook.com", "hotmail.com",
    "rediffmail.com", "proton.me", "protonmail.com", "icloud.com", "live.com", "zohomail.in",
}
# Links that anyone can create. They do not show who the company is.
SHARED_SITES = {
    "forms.gle", "google.com", "wa.me", "whatsapp.com", "t.me", "telegram.me", "bit.ly", "tinyurl.com",
    "linkedin.com", "instagram.com", "facebook.com", "youtube.com", "internshala.com", "unstop.com",
    "naukri.com", "indeed.com", "typeform.com", "airtable.com", "notion.site", "linktr.ee",
}
TWO_PART_ENDINGS = {"co.in", "ac.in", "org.in", "net.in", "edu.in", "gov.in", "co.uk", "ac.uk", "com.au"}
LEGAL_WORDS = re.compile(r"\b(?:pvt|private|ltd|limited|llp|inc)\b\.?", re.IGNORECASE)


def main_domain(address: str) -> str:
    """"https://careers.abc.co.in/jobs" and "hr@abc.co.in" both become "abc.co.in"."""
    if "@" in address and "://" not in address:
        host = address.rsplit("@", 1)[1]
    else:
        try:
            host = urlsplit(address if "://" in address else "https://" + address).hostname or ""
        except ValueError:
            return ""
    parts = host.lower().strip(".").split(".")
    size = 3 if ".".join(parts[-2:]) in TWO_PART_ENDINGS else 2
    return ".".join(parts[-size:])


def name_matches_domain(name: str, domain: str) -> bool:
    words = re.findall(r"[a-z0-9]+", LEGAL_WORDS.sub(" ", name.lower()))
    label = domain.split(".")[0].replace("-", "")
    if not words or not label:
        return False
    joined, initials = "".join(words), "".join(word[0] for word in words)
    return (
        label in joined
        or joined in label
        or (len(words[0]) >= 4 and words[0] in label)
        or (len(initials) >= 3 and initials == label)
    )


def check_company(facts: list[Fact]) -> Answer:
    names, emails = pick(facts, "company"), pick(facts, "email")
    sites = [fact for fact in pick(facts, "website") if main_domain(fact.value) not in SHARED_SITES]
    shared_links = [fact for fact in pick(facts, "website") if main_domain(fact.value) in SHARED_SITES]
    free_emails = [fact for fact in emails if main_domain(fact.value) in FREE_EMAIL]

    details = [
        Detail(name="Name", value=first_value(names, "company")),
        Detail(name="Website", value=first_value(sites, "website")),
        Detail(name="Email", value=first_value(emails, "email")),
    ]
    answer = {"question": "company", "title": "Who is behind it?", "details": details}

    if sites:
        site_domain = main_domain(sites[0].value)
        other_emails = [fact for fact in emails if main_domain(fact.value) != site_domain]
        if other_emails:
            kind = "a free email address" if other_emails[0] in free_emails else "a different domain"
            return Answer(
                **answer, code="conflict", label="Conflict", level="ask",
                explanation=f"The website is {site_domain}, but the email {other_emails[0].value} uses {kind}.",
                advice="Ask for an email from the company domain. Small companies do use free email, so this is a question, not proof.",
                ask_company=f"Can you email me from an address that ends in {site_domain}?",
                evidence=sites[:1] + other_emails,
            )
        if names and not name_matches_domain(names[0].value, site_domain):
            return Answer(
                **answer, code="name_differs", label="Name differs", level="ask",
                explanation=f"The company name {names[0].value} does not appear in the website address {site_domain}.",
                advice="Ask how the company and the website are connected.",
                ask_company=f"How is {names[0].value} connected to {site_domain}?",
                evidence=names + sites[:1],
            )
        if names or emails:
            compared = [word for word, found in (("name", names), ("email", emails)) if found]
            return Answer(
                **answer, code="match", label="Details match", level="clear",
                explanation=f"The {' and '.join(compared)} in the listing match {site_domain}. "
                "This compares the details with each other. It does not check that the company is real.",
                advice="Open the website yourself and look for this internship there.",
                evidence=names + sites[:1] + emails,
            )
    elif free_emails:
        return Answer(
            **answer, code="free_email_only", label="Free email only", level="ask",
            explanation=f"The only contact is {free_emails[0].value}, a free email address, and no company website is given.",
            advice="Ask for the company website and an email from its domain. Small companies do use free email, so this is a question, not proof.",
            ask_company="What is your company website, and can you email me from the company domain?",
            evidence=names + free_emails,
        )

    if names or sites or emails:
        return Answer(
            **answer, code="not_enough", label="Not enough information", level="ask",
            explanation="There are too few company details to compare with each other.",
            advice="Ask for the details that are missing.",
            ask_company="What is your company name, website and official email address?",
            evidence=names + sites[:1] + emails + shared_links,
        )
    return Answer(
        **answer, code="not_stated", label=NOT_STATED, level="ask",
        explanation="No company name, website or email was found.",
        advice="Do not share documents until you know who is asking.",
        ask_company="Which company is this internship with, and what is its website?",
        evidence=shared_links,
    )


# ------------------------------------------------------------------------- pay


def check_pay(facts: list[Fact]) -> Answer:
    fixed, conditional = pick(facts, "pay_amount"), pick(facts, "pay_condition")
    unpaid, vague = pick(facts, "unpaid"), pick(facts, "pay_vague")
    amounts = fixed or conditional
    answer = {
        "question": "pay",
        "title": "What does it pay?",
        "details": [Detail(name="Amount", value=amounts[0].value if amounts else NOT_STATED)],
    }

    if amounts and unpaid:
        return Answer(
            **answer, code="conflict", label="Conflict", level="ask",
            explanation="One line gives an amount and another line says there is no pay.",
            advice="Ask which line is correct, and for which months.",
            ask_company="Your listing mentions a stipend and also an unpaid period. Which months are paid, and how much?",
            evidence=amounts + unpaid,
        )
    if fixed:
        return Answer(
            **answer, code="amount", label="Amount given", level="clear",
            explanation="The listing gives an amount.",
            advice="Make sure the same amount is in the offer letter.",
            evidence=fixed,
        )
    if conditional:
        return Answer(
            **answer, code="not_fixed", label="Not fixed", level="ask",
            explanation="An amount is given, but it depends on something, so you may get less.",
            advice="Ask for the lowest amount you will get, in writing.",
            ask_company="What is the minimum fixed amount I will be paid each month?",
            evidence=conditional + vague,
        )
    if unpaid:
        return Answer(
            **answer, code="unpaid", label="Unpaid", level="ask",
            explanation="The listing says there is no pay.",
            advice="Decide if the learning is worth your time.",
            ask_company="Is there any stipend or travel support for this internship?",
            evidence=unpaid,
        )
    explanation = "The listing talks about pay but gives no amount." if vague else "No line about pay was found."
    return Answer(
        **answer, code="not_stated", label=NOT_STATED, level="ask", explanation=explanation,
        advice="Ask for the fixed monthly amount in writing.",
        ask_company="What is the fixed monthly stipend, and when is it paid?",
        evidence=vague,
    )


# ------------------------------------------------------------------------ time


def number_range(value: str) -> tuple[int, int]:
    """"15 to 25" becomes (15, 25) and "20" becomes (20, 20)."""
    numbers = [int(number) for number in re.findall(r"\d+", value)]
    return min(numbers), max(numbers)


def check_time(facts: list[Fact], free_hours: int | None) -> Answer:
    weekly, daily, days = pick(facts, "hours_week"), pick(facts, "hours_day"), pick(facts, "days_week")
    length_and_place = pick(facts, "length")[:1] + pick(facts, "place")[:1]
    answer = {"question": "time", "title": "Does it fit my time?"}

    hours, hours_text = None, NOT_STATED
    if weekly:
        hours = number_range(weekly[0].value)
        hours_text = f"{weekly[0].value} a week"
        hour_lines = weekly
    elif daily and days:
        low, high = number_range(daily[0].value)
        day_count = int(days[0].value)
        hours = (low * day_count, high * day_count)
        hours_text = f"{daily[0].value} a day x {day_count} days = {'-'.join(str(n) for n in dict.fromkeys(hours))} a week"
        hour_lines = daily[:1] + days[:1]
    else:
        hour_lines = daily + pick(facts, "hours_unclear")
        if hour_lines:
            hours_text = "No weekly number"

    answer["details"] = [
        Detail(name="Hours", value=hours_text),
        Detail(name="Length", value=first_value(facts, "length")),
        Detail(name="Place", value=first_value(facts, "place")),
    ]
    answer["evidence"] = hour_lines + length_and_place
    ask_hours = "How many hours a week do you expect, and are the timings fixed?"

    if hours is None:
        if hour_lines:
            return Answer(
                **answer, code="not_enough", label="Not enough information", level="ask",
                explanation="The listing talks about timing but does not give the hours for a full week.",
                advice="Ask for the number of hours a week.", ask_company=ask_hours,
            )
        return Answer(
            **answer, code="not_stated", label=NOT_STATED, level="ask",
            explanation="No line about working hours was found.",
            advice="Ask for the number of hours a week.", ask_company=ask_hours,
        )

    low, high = hours
    if free_hours is None:
        return Answer(
            **answer, code="hours_given", label="Hours given", level="clear",
            explanation="Enter your free hours to compare them with this listing.",
            advice="Count your classes, travel and exams first.",
        )
    if high <= free_hours:
        return Answer(
            **answer, code="fits", label="Fits", level="clear",
            explanation=f"It asks for {high} hours a week at most. You have {free_hours} free.",
            advice="Nothing needed.",
        )
    if low > free_hours:
        return Answer(
            **answer, code="does_not_fit", label="Does not fit", level="ask",
            explanation=f"It asks for at least {low} hours a week. You have {free_hours} free.",
            advice="Ask if fewer hours are possible before you apply.",
            ask_company=f"I can give {free_hours} hours a week during the semester. Is that enough?",
        )
    return Answer(
        **answer, code="may_not_fit", label="May not fit", level="ask",
        explanation=f"It asks for {low} to {high} hours a week. You have {free_hours} free.",
        advice="Ask how often the higher number is expected.",
        ask_company=f"I can give {free_hours} hours a week. How often would you need more than that?",
    )


def four_answers(facts: list[Fact], free_hours: int | None) -> list[Answer]:
    return [check_company(facts), check_cost(facts), check_pay(facts), check_time(facts, free_hours)]

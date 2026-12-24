"""Step 2, Extract: find facts in the listing with fixed patterns.

Every pattern works on one line (or sentence) at a time, and every fact keeps
that line as its quote. No language model is needed here.
"""

import re

from .models import Fact

I = re.IGNORECASE

# ---------------------------------------------------------------- text helpers

INVISIBLE = re.compile("[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad\x00-\x08\x0b-\x1f\x7f]")
SENTENCE_END = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9])")
SHORT_FORMS = ("rs.", "pvt.", "ltd.", "no.", "approx.", "e.g.", "i.e.")


def clean_text(text: str) -> str:
    """Remove invisible characters that could hide or reverse words."""
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\u00a0", " ")
    return INVISIBLE.sub("", text).strip()


def split_lines(text: str) -> list[str]:
    """Split into lines, then sentences. Each piece is an exact part of the text."""
    pieces = []
    for line in text.split("\n"):
        start = 0
        for gap in SENTENCE_END.finditer(line):
            if line[start:gap.start()].lower().endswith(SHORT_FORMS):
                continue  # "Rs. 500" is not the end of a sentence
            pieces.append(line[start:gap.start()].strip())
            start = gap.end()
        pieces.append(line[start:].strip())
    return [piece for piece in pieces if piece]


# ------------------------------------------------------------------------ cost

MONEY = r"(?:(?:rs\.?|inr|₹)\s*\d[\d,]*k?|\d[\d,]*\s*(?:rupees|rs\b|inr\b|/-))"
MONEY_RANGE = MONEY + r"(?:\s*(?:-|–|to)\s*(?:rs\.?|inr|₹)?\s*\d[\d,]*k?)?"

# Phrases that say there is no fee. They are removed before looking for a fee,
# so "No registration fee, only a deposit of Rs 999" is still caught.
OTHER_WORD = r"(?:(?!(?:but|only|however|just|except|pay|paying)\b)\w+[\s/,-]+)"
NO_FEE = re.compile(
    rf"\b(?:no|zero|without)\s+{OTHER_WORD}{{0,4}}(?:fees?|charges|deposits?|payments?)\b"
    r"|\bno\s+(?:extra\s+|hidden\s+)?costs?\b"
    r"|\b(?:do|does|will)(?:\s+not|n't)\s+(?:charge|take|collect|ask)\b.{0,30}?\b(?:fees?|payments?|money|deposits?|anything|charges)\b"
    r"|\bnever\s+(?:charge|take|collect|ask)\b.{0,30}?\b(?:fees?|payments?|money|deposits?|anything|charges)\b"
    r"|\bfree\s+of\s+(?:cost|charge)\b|\b100%\s+free\b|\bfree\s+to\s+(?:join|apply)\b"
    r"|\bfees?\s*[:-]\s*(?:nil|none|no|zero|0|free)\b"
    r"|\bfees?\s+(?:is\s+|are\s+|has\s+been\s+)?waived\b(?!\s+for)",
    I,
)

FEE_NAME = re.compile(
    r"\b(?:registration|application|enrol?ment|processing|onboarding|joining|training|course"
    r"|program(?:me)?|certificat(?:e|ion)|exam(?:ination)?|security|caution|refundable|admission"
    r"|seat|kit|documentation|verification|interview)\s+(?:\w+\s+)?(?:fees?|charges|deposit|amount|cost)\b"
    rf"|\b(?:fees?|deposit)\s*(?:of|is|:|-)\s*{MONEY}",
    I,
)
STUDENT_PAYS = re.compile(rf"\b(?:pay|transfer|send|remit|deposit|invest)\b.{{0,40}}?{MONEY}", I)
COMPANY_PAYS = re.compile(r"\b(?:we|company|employer)\s+(?:will\s+|also\s+)?(?:pay|provide|give|offer)\b", I)
ITEM_FOR_SALE = re.compile(
    rf"\b(?:certificate|training|course|kit|portal|access|lor)\b.{{0,60}}?\b(?:for|at|costs?)\s+(?:only\s+|just\s+)?{MONEY}", I
)
MONEY_DUE = re.compile(
    rf"{MONEY}.{{0,40}}?\b(?:payable|to\s+be\s+paid|refundable|is\s+collected|is\s+received)\b", I
)
UNCLEAR_FEE = re.compile(
    r"\bpaid\s+(?:training|certificat\w+|course|workshop|bootcamp)\b"
    r"|\b(?:fees?|charges)\s+(?:may\s+|will\s+)?(?:apply|applicable|be\s+informed)\b",
    I,
)
PAY_WORD = re.compile(r"\b(?:stipend|salary|remuneration|honorarium)\b", I)


def is_fee_line(line: str) -> bool:
    rest = NO_FEE.sub(" ", line)
    if FEE_NAME.search(rest):
        return True
    if PAY_WORD.search(rest) or COMPANY_PAYS.search(rest):
        return False  # the money goes to the student, not from the student
    return bool(STUDENT_PAYS.search(rest) or ITEM_FOR_SALE.search(rest) or MONEY_DUE.search(rest))


def find_cost(line: str) -> list[Fact]:
    facts = []
    if NO_FEE.search(line):
        facts.append(Fact(field="no_fee", value=NO_FEE.search(line).group(), quote=line))
    if is_fee_line(line):
        amount = re.search(MONEY, line, I)
        facts.append(Fact(field="fee", value=amount.group() if amount else "amount not given", quote=line))
    elif UNCLEAR_FEE.search(line):
        facts.append(Fact(field="possible_fee", value=UNCLEAR_FEE.search(line).group(), quote=line))
    return facts


# ------------------------------------------------------------------------- pay

UNPAID = re.compile(
    r"\bunpaid\b|\b(?:no|without(?:\s+any)?)\s+stipend\b"
    r"|\bstipend\s*(?:is\s+|[:-]\s*)?(?:nil|none|no\b|0\b|not\s+(?:provided|given|available|offered))",
    I,
)
EARNING_WORD = re.compile(r"\b(?:stipend|salary|remuneration|honorarium|pay|paid|earn)\b", I)
BARE_AMOUNT = re.compile(r"\bstipend\D{0,15}(\d[\d,]{2,})", I)  # "Stipend: 9000 per month"
PAY_CONDITION = re.compile(r"\bup\s*to\b|\bcommission\b|\bperformance\b|\bincentives?\b|\bper\s+(?:sale|referral)\b", I)
LATER_JOB = re.compile(r"\b(?:ppo|lpa|ctc)\b", I)
VAGUE_PAY = re.compile(r"\b(?:stipend|salary|remuneration|honorarium)\b|\bpaid\s+internship\b", I)


def find_pay(line: str) -> list[Fact]:
    if is_fee_line(line):
        return []
    if UNPAID.search(line):
        return [Fact(field="unpaid", value=UNPAID.search(line).group(), quote=line)]
    if LATER_JOB.search(line) and not PAY_WORD.search(line):
        return []  # a job offer after the internship is not internship pay
    amount = re.search(MONEY_RANGE, line, I)
    bare = BARE_AMOUNT.search(line)
    if EARNING_WORD.search(line) and (amount or bare):
        value = amount.group() if amount else bare.group(1)
        field = "pay_condition" if PAY_CONDITION.search(line) else "pay_amount"
        return [Fact(field=field, value=value, quote=line)]
    if VAGUE_PAY.search(line):
        return [Fact(field="pay_vague", value=VAGUE_PAY.search(line).group(), quote=line)]
    return []


# ------------------------------------------------------------------------ time

HOURS = r"(\d{1,3}(?:\s*(?:-|–|to)\s*\d{1,3})?)\s*\+?\s*(?:or\s+more\s+)?(?:hours?|hrs?)"
HOURS_WEEK = re.compile(rf"{HOURS}\s*(?:/|per|a|each|every|in\s+a)?\s*(?:weekly|week|wk)\b|\bweekly\s*:?\s*{HOURS}", I)
HOURS_DAY = re.compile(rf"{HOURS}\s*(?:/|per|a|each|every)?\s*(?:daily|day)\b", I)
DAYS_WEEK = re.compile(r"\b([1-7])\s*days?\s*(?:/|per|a|each|every|in\s+a)?\s*week\b", I)
HOURS_UNCLEAR = re.compile(
    r"\bfull[- ]time\b(?!\s+(?:offer|job|role))|\bpart[- ]time\b|\bown\s+pace\b|\bflexible\b"
    r"|\b\d{1,2}(?::\d\d)?\s*[ap]m\s*(?:-|–|to)\s*\d{1,2}(?::\d\d)?\s*[ap]m\b",
    I,
)
LENGTH = re.compile(
    r"(?<!first )(?<!last )\b(\d{1,2}|one|two|three|four|five|six)[\s-]*(months?|weeks?)\b(?!\s+of\s+(?:paid\s+)?training)", I
)
LOCATION_LABEL = re.compile(r"^(?:location|place)\s*[:-]\s*(.{2,60})$", I)
PLACE = re.compile(r"\b(?:remote(?:ly)?|work\s+from\s+home|wfh|from\s+home|on-?site|hybrid|online|virtual|[A-Z][a-z]+\s+office)\b")


def find_time(line: str) -> list[Fact]:
    facts = []
    week, day, days = HOURS_WEEK.search(line), HOURS_DAY.search(line), DAYS_WEEK.search(line)
    if week:
        facts.append(Fact(field="hours_week", value=week.group(1) or week.group(2), quote=line))
    if day:
        facts.append(Fact(field="hours_day", value=day.group(1), quote=line))
    if days:
        facts.append(Fact(field="days_week", value=days.group(1), quote=line))
    if HOURS_UNCLEAR.search(line) and not week:
        facts.append(Fact(field="hours_unclear", value=HOURS_UNCLEAR.search(line).group(), quote=line))
    if LENGTH.search(line):
        facts.append(Fact(field="length", value=LENGTH.search(line).group(), quote=line))
    place = LOCATION_LABEL.search(line)
    if place:
        facts.append(Fact(field="place", value=place.group(1), quote=line))
    elif PLACE.search(line):
        facts.append(Fact(field="place", value=PLACE.search(line).group(), quote=line))
    return facts


# --------------------------------------------------------------------- company

EMAIL = re.compile(r"[\w.+-]{1,64}@(?:[a-z0-9-]{1,63}\.){1,4}[a-z]{2,10}", I)
WEBSITE = re.compile(
    r"https?://[^\s<>\"')|]{3,300}"
    r"|\b(?:[a-z0-9-]{1,63}\.){1,4}(?:com|in|org|net|io|co|ai|dev|tech|edu|info|online|site|xyz|app|example)\b(?:/[^\s<>\"')|]{0,200})?",
    I,
)
NOT_WEBSITES = {"asp.net", "vb.net", "ado.net", "socket.io"}

NAME = r"[A-Z][\w'’]*(?:\s+(?:&\s+)?[A-Z][\w'’]*){0,4}"
ORG_WORD = (
    r"(?:Labs?|Technologies|Systems|Software|Solutions|Foundation|Academy|Institute|Council|Media"
    r"|Edutech|Analytics|Robotics|Studios?|Skills|Pvt\.?\s*Ltd|Private\s+Limited|LLP|Ltd|Limited|Inc)"
)
COMPANY_NAMES = [
    re.compile(rf"^(?i:company(?:\s+name)?|organi[sz]ation|employer)\s*[:-]\s*({NAME})"),
    re.compile(rf"\b((?:[A-Z][\w'’]*\s+){{1,3}}?{ORG_WORD})\b"),
    re.compile(rf"\b({NAME})\s+(?:is\s+|are\s+)?(?:hiring|looking\s+for|offering|needs|invites|seeks)\b"),
    re.compile(rf"\b(?i:intern|internship|opportunity)\s+(?:with|at|by|from)\s+(?:the\s+)?({NAME})"),
    re.compile(r"\bthe\s+([A-Z]\w*(?:\s+[A-Z]\w*)+)\s+internship\b"),
]
NOT_NAMES = {"We", "This", "Our", "The", "Urgent", "It", "I", "You", "Hi", "Selected", "Candidates"}


def find_company(line: str) -> list[Fact]:
    facts = [Fact(field="email", value=email, quote=line) for email in EMAIL.findall(line)]
    for match in WEBSITE.finditer(EMAIL.sub(" ", line)):
        site = match.group().rstrip(".,;:!?")
        if site.lower() not in NOT_WEBSITES:
            facts.append(Fact(field="website", value=site, quote=line))
    return facts


def find_company_name(lines: list[str]) -> list[Fact]:
    """Try the clearest pattern on every line first, then the next pattern."""
    for pattern in COMPANY_NAMES:
        for line in lines:
            match = pattern.search(line)
            if match and match.group(1).split()[0] not in NOT_NAMES:
                return [Fact(field="company", value=match.group(1), quote=line)]
    return []


def extract_facts(text: str) -> list[Fact]:
    lines = split_lines(text)
    facts = find_company_name(lines)
    for line in lines:
        facts += find_cost(line) + find_pay(line) + find_time(line) + find_company(line)
    return facts

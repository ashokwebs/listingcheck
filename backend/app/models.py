"""The shapes of data that move through the app."""

from typing import Literal

from pydantic import BaseModel

Level = Literal["warn", "ask", "clear"]


class Fact(BaseModel):
    """Something the listing says, with the exact words that say it."""

    field: str  # for example "fee", "email" or "hours_week"
    value: str  # for example "Rs 999"
    quote: str  # the exact line or sentence from the listing
    source: Literal["rule", "model"] = "rule"
    start: int = -1  # where the quote begins in the listing, filled in by verify.py
    end: int = -1


class Detail(BaseModel):
    name: str
    value: str


class Answer(BaseModel):
    """The answer to one of the four questions."""

    question: str  # "cost", "company", "pay" or "time"
    title: str
    code: str  # short result name used by tests, for example "fee_found"
    label: str  # result shown to the student, for example "Fee found"
    level: Level
    explanation: str
    advice: str
    ask_company: str | None = None  # a message the student can send
    details: list[Detail] = []
    evidence: list[Fact] = []


class CheckResult(BaseModel):
    listing: str  # the cleaned text that all quote positions refer to
    answers: list[Answer]
    enough_information: bool
    dropped_quotes: int  # model quotes thrown away because they were not in the listing
    model_note: str

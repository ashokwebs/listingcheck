# Progress facts for the Round 2 PDF

Written on 24 December 2026. All the code so far was written on that day, during Round 1. The git history has the times.

## What works

- Paste a listing, enter free hours, and get four answers: company, cost, pay and time.
- Every finding shows its exact line, and the same line is marked in the listing.
- Missing information gives "Not stated" or "Not enough information", with a question to send. All questions can be copied together.
- Money that the rules cannot explain is shown as "Possible fee".
- It works on a phone-sized screen and without any key or internet access once installed.
- Text inside a listing cannot give the app instructions or run as HTML.

## How it was built

1. 40 made-up listings with expected answers were written first.
2. `extract.py` finds facts with fixed patterns and keeps the line for each fact.
3. `verify.py` drops a fact if its quote is not in the listing.
4. `rules.py` turns facts into answers with plain functions.
5. FastAPI serves the API and the React and TypeScript page.
6. An optional language model can suggest missed lines. It is off by default.

## Measured results

All listings are made up. Expected answers were saved in git before each first run.

| First run on | Commit | Fees marked "Fee found" | Wrong "Fee found" | Clean listings with a false alarm |
| --- | --- | --- | --- | --- |
| Set 1, 40 listings | not saved separately | 12 of 12 | 0 of 28 | 0 of 6 |
| Set 2, 20 listings | `759448f` | 1 of 7 | 1 of 13 | 1 of 5 |
| Set 3, 20 listings | `5169d9e` | 3 of 7 | 2 of 13 | 2 of 3 |
| Set 4, 20 listings | `f64b48c` | 2 of 7, and 3 more as "Possible fee" | 1 of 13 | 4 of 5 |

Correct answers in the first run on set 4: company 19 of 20, cost 12 of 20, pay 17 of 20, time 18 of 20.

Quotes shown that were not in the listing: 0 in every set (277, 109, 122 and 132 quotes shown).

How to read this:

- Set 1 is not evidence of accuracy. The patterns were written with those listings in mind.
- After sets 2 and 3 the patterns were improved, so scores on those sets are now higher and no longer a fair test.
- After set 4, three wrong readings were corrected and amounts were given a length limit. The current code finds 3 of 7 fees there, plus 3 as "Possible fee".
- To repeat a first run, check out the commit and run `evaluate.py` with that set.
- The listings, the answers and the patterns come from the same source. Nobody else has checked the labels yet.

**What was learned:** fixed patterns alone miss many ways of asking for money. This is the reason for the optional language model, and for showing unexplained money as a question.

## Problems found by testing

- A 20,000 character number took 47 seconds to check. Amounts now have a length limit, and a test covers it.
- The first font drew a line through zeros, so "Rs 1000" looked crossed out. The font was changed.
- A "100% free" line was marked in the colour for "Asks for money" when a fee was also found. It is now marked as a question.

## Tests

- 82 backend tests and 4 page tests pass.
- The running app was also opened in a headless browser: HTML in a listing stayed as text, the phone layout did not scroll sideways, and the page contacted no other site.

## Screenshots

- `screenshots/01-start.png`: start page
- `screenshots/02-fee-found.png`: a deposit and a company conflict
- `screenshots/03-clear-listing.png`: a listing that states everything
- `screenshots/04-not-enough-information.png`: text that answers nothing
- `screenshots/05-phone.png`: phone layout, "100% free" next to a deposit

## Differences from the Round 1 deck

| Deck | Now |
| --- | --- |
| A language model extracts the facts, then code checks them | Fixed patterns extract first. The model is optional and only fills gaps |
| Upload a screenshot | Built, but needs a model key and has not been tried with a real one |
| Free tier of Gemini or Groq | Code is ready for both, tested only with made-up replies |
| Test listings labelled by hand | Labels are written, but Ashok still has to review them |
| Online, video, tried by students | Not started |

## Blockers and help needed

- The event rule says code "must be built during the hackathon window" but gives no start date. Ask the organisers if code written on 24 December counts.
- A free key is needed to measure how much the language model helps.
- Real listings are needed for testing, with personal details removed.
- Question for a mentor: how should the app balance missed fees against false alarms?

## Next steps

1. Get the organisers' answer about the dates.
2. Review the labels and read every file.
3. Run the four sets with a real model and compare with the numbers above.
4. Test with real listings and a few students.
5. Put it online and record the video.

## 25 December: the agent

- New: `agent.py`. It uses a language model to pick tools, looks up the company's domain, judges replies and decides when to stop. The README has the design and the scores.
- The model has now run with a real Groq key (`openai/gpt-oss-20b`, and `qwen/qwen3.8-27b` for the Future AGI check).
- Problems found: a planted "no fee" line hid a payment request; the small model makes one tool call at a time, so the loop stopped early; calls took 30 seconds because of a broken IPv6 network, so the app now connects over IPv4.
- Groq's free key allows 100 requests a day for each model. One full test of both reply sets uses about 40 to 50.

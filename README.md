# ListingCheck

Paste an internship listing. See who is behind it, what it costs, what it pays, and what it leaves out.

ListingCheck is a student project by Ashok Raj Pasala for Build Setu 2026. It is an early prototype that runs on your own computer.

![A listing with a fee, its four answers and the marked lines](docs/screenshots/02-fee-found.png)

## What it does

It answers four questions from the text of the listing:

| Question | What it looks at |
| --- | --- |
| Who is behind it? | Company name, website and email domain, and whether they match each other |
| What does it cost me? | Fees, deposits, paid training and paid certificates |
| What does it pay? | The amount, or a note that no fixed amount is given |
| Does it fit my time? | Hours, length and place, compared with your free hours |

- Each finding shows the exact line it came from, and that line is marked in the listing.
- If the listing does not say, the answer is "Not stated" or "Not enough information", with a question to send to the company.
- It never says "safe" or "scam". It checks the listing, not the company.
- It does not open links from a listing and does not save the listing.

## Run it

You need Python 3 and Node.js 22.18 or newer. It was tested with Python 3.13 and Node 22.22 on Linux.

```bash
# 1. Build the web page
cd frontend
npm install
npm run build

# 2. Start the app
cd ../backend
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/uvicorn app.main:app --port 8000
```

Open http://127.0.0.1:8000

While changing the page, keep the server running and use `npm run dev` in `frontend`.

## Test it

```bash
cd backend
.venv/bin/python -m pytest
.venv/bin/python evaluate.py                   # 40 made-up listings
.venv/bin/python evaluate.py fourth_set.json   # 20 more, see below

cd ../frontend
npm test
```

If your shell sets `PYTHONPATH`, run `unset PYTHONPATH` first.

## How it works

```
text -> extract.py -> verify.py -> rules.py -> four answers
             (model_reader.py can add lines, if it is switched on)
```

| File | Job |
| --- | --- |
| `backend/app/extract.py` | Finds facts with fixed patterns, one line at a time |
| `backend/app/verify.py` | Drops any fact whose quote is not in the listing |
| `backend/app/rules.py` | Turns the facts into four answers |
| `backend/app/model_reader.py` | Optional language model, off by default |
| `backend/app/checker.py` | Runs the steps in order |
| `backend/app/main.py` | Web API, size limits and security headers |
| `backend/app/models.py` | The shapes of the data |
| `backend/evaluate.py` | Compares the answers with the expected ones |
| `backend/test_listings/` | 100 made-up listings with expected answers |
| `frontend/src/App.tsx` | The page and its state |
| `frontend/src/ListingForm.tsx` | Text box, free hours, screenshot and examples |
| `frontend/src/AnswerList.tsx` | The four answers and the questions to send |
| `frontend/src/MarkedListing.tsx`, `marks.ts` | Marks the quoted lines in the listing |
| `frontend/src/api.ts` | Calls to the Python API |

## Optional language model

The app works without a key. With one, a model can point at lines the patterns missed, and it can read text from a screenshot.

```bash
export LISTINGCHECK_PROVIDER=gemini     # or groq
export LISTINGCHECK_MODEL=...           # a model name from the provider's website
export LISTINGCHECK_API_KEY=...         # your own key, never commit it
```

The model only suggests lines. A suggestion is dropped if its quote is not in the listing, and it cannot replace what the fixed rules found. A fee suggested by the model is shown as "Possible fee".

When this is on, the listing is sent to that provider. Google says content on its free tier is used to improve its products, so do not paste private details.

**This part has only been tested with made-up replies. It has not been run with a real key.**

## How well it works today

The fixed patterns recognise common wording and miss a lot of other wording. The fairest number is the first run on the fourth set, whose answers were written down before the run:

- 2 of 7 listings with a fee were marked "Fee found", and 3 more were shown as "Possible fee". 2 were missed.
- 1 of 13 other listings was wrongly marked "Fee found".
- 4 of 5 clean listings had at least one answer that raised a question it should not have.
- 0 of 132 quotes shown were missing from the listing.

This is a small set of made-up listings, so it says little about real ones. The other runs are in [docs/PROGRESS.md](docs/PROGRESS.md).

## Not done yet

- Trying the language model and screenshot reading with a real key
- Testing with real listings and real students
- Putting it online, with a limit on requests per visitor
- Understanding office timings such as "10 am to 6 pm", and emails written as "name [at] site"
- Languages other than English
- Company registry lookups and a browser extension

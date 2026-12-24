import { useEffect, useRef, useState } from "react";
import AnswerList from "./AnswerList";
import { checkListing, getStatus, type CheckResult, type Status } from "./api";
import ListingForm from "./ListingForm";
import MarkedListing from "./MarkedListing";

export default function App() {
  const [status, setStatus] = useState<Status | null>(null);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [checkCount, setCheckCount] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const resultRef = useRef<HTMLElement>(null);

  useEffect(() => {
    getStatus().then(setStatus).catch((problem: Error) => setError(problem.message));
  }, []);

  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  async function check(text: string, freeHours: number | null) {
    setBusy(true);
    setError("");
    try {
      setResult(await checkListing(text, freeHours));
      setCheckCount((count) => count + 1);
    } catch (problem) {
      setResult(null);
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header>
        <div className="page">
          <p className="name">ListingCheck</p>
          <h1>Read the listing before it costs you</h1>
          <p>Paste an internship listing. See who is behind it, what it costs, what it pays, and what it leaves out.</p>
        </div>
      </header>

      <main className="page">
        <ListingForm status={status} busy={busy} onCheck={check} onError={setError} />
        {error && <p className="error" role="alert">{error}</p>}

        {result && (
          <section className="outcome" ref={resultRef} tabIndex={-1} aria-label="Result">
            {!result.enough_information && (
              <p className="error">Not enough information. This text does not answer any of the four questions.</p>
            )}
            <div className="columns">
              <AnswerList key={checkCount} answers={result.answers} />
              <MarkedListing listing={result.listing} answers={result.answers} />
            </div>
            <p className="note">
              {result.model_note}
              {result.dropped_quotes > 0 && ` ${result.dropped_quotes} suggestions were dropped because their quote was not in the listing.`}
            </p>
          </section>
        )}
      </main>

      <footer className="page">
        <p>This checks the listing, not the company. It can miss things, and a clear listing can still be dishonest.</p>
      </footer>
    </>
  );
}

import { useEffect, useRef, useState } from "react";
import AnswerList from "./AnswerList";
import { getStatus, openCase, sendReply, type Case, type Status } from "./api";
import CasePanel from "./CasePanel";
import ListingForm from "./ListingForm";
import MarkedListing from "./MarkedListing";

export default function App() {
  const [status, setStatus] = useState<Status | null>(null);
  const [result, setResult] = useState<Case | null>(null);
  const [checkCount, setCheckCount] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const resultRef = useRef<HTMLElement>(null);

  useEffect(() => {
    getStatus().then(setStatus).catch((problem: Error) => setError(problem.message));
  }, []);

  useEffect(() => {
    if (checkCount) resultRef.current?.focus();
  }, [checkCount]);

  async function check(text: string, freeHours: number | null) {
    setBusy(true);
    setError("");
    try {
      setResult(await openCase(text, freeHours));
      setCheckCount((count) => count + 1);
    } catch (problem) {
      setResult(null);
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addReply(reply: string) {
    if (!result) return false;
    setBusy(true);
    setError("");
    try {
      setResult(await sendReply(result, reply));
      return true;
    } catch (problem) {
      setError((problem as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const enough = result?.answers.some((answer) => answer.label !== "Not stated");

  return (
    <>
      <header>
        <div className="page">
          <p className="name">ListingCheck</p>
          <h1>Read the listing before it costs you</h1>
          <p>Paste an internship listing. See what it says and what it leaves out, get the questions to send, then paste the reply to see if it answers them.</p>
        </div>
      </header>

      <main className="page">
        <ListingForm status={status} busy={busy} onCheck={check} onError={setError} />
        {error && <p className="error" role="alert">{error}</p>}

        {result && (
          <section className="outcome" ref={resultRef} tabIndex={-1} aria-label="Result">
            {!enough && (
              <p className="error">Not enough information. This text does not answer any of the four questions.</p>
            )}
            <CasePanel key={`case-${checkCount}`} current={result} busy={busy} onReply={addReply} />
            <div className="columns">
              <AnswerList key={checkCount} answers={result.answers} />
              <MarkedListing listing={result.listing} answers={result.answers} />
            </div>
          </section>
        )}
      </main>

      <footer className="page">
        <p>This checks the listing, not the company. It can miss things, and a clear listing can still be dishonest.</p>
      </footer>
    </>
  );
}

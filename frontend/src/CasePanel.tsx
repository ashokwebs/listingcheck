import { useState } from "react";
import type { Case } from "./api";

const VERDICTS: Record<string, string> = {
  answered: "Answered",
  avoided: "Not answered",
  contradicts: "Does not match the listing",
  asks_for_money: "Asks you to pay",
};
const NAMES: Record<string, string> = {
  company: "Who is behind it",
  cost: "What it costs",
  pay: "What it pays",
  time: "Your time",
  domain: "New web domain",
  money: "Payment",
};
const TOOLS: Record<string, string> = {
  read_with_rules: "Fixed rules",
  point_at_lines: "Model pointed at a line",
  look_up_domain: "Domain record",
  judge_reply: "Reply judged",
  model: "Model",
};

type Props = { current: Case; busy: boolean; onReply: (reply: string) => Promise<boolean> };

export default function CasePanel({ current, busy, onReply }: Props) {
  const [reply, setReply] = useState("");
  const [draft, setDraft] = useState({ from: current.message, text: current.message });
  const [copied, setCopied] = useState("");
  // A new round brings a new message, so the edited one is replaced.
  if (draft.from !== current.message) setDraft({ from: current.message, text: current.message });

  const latest = current.notes.filter((note) => note.round === current.replies.length);

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(draft.text);
      setCopied("Copied. You send it yourself.");
    } catch {
      setCopied("Copying is blocked here. Select the text instead.");
    }
  }

  return (
    <section className={`case ${current.status}`} aria-labelledby="case-heading">
      <h2 id="case-heading">{current.replies.length ? `After reply ${current.replies.length}` : "What to do next"}</h2>
      <p className="summary" role="status">{current.summary}</p>
      {current.domain_note && <p>{current.domain_note}</p>}

      {latest.length > 0 && (
        <ul className="verdicts">
          {latest.map((note) => (
            <li key={note.question}>
              <strong>{NAMES[note.question] ?? note.question}:</strong> {VERDICTS[note.verdict] ?? note.verdict}
              {note.quote && <blockquote className={note.verdict === "answered" ? "clear" : "warn"}>{note.quote}</blockquote>}
            </li>
          ))}
        </ul>
      )}

      {current.status === "waiting_for_student" && (
        <div className="exchange">
          <div>
            <label htmlFor="message">Message to the company</label>
            <textarea
              id="message"
              value={draft.text}
              onChange={(event) => setDraft({ ...draft, text: event.target.value })}
            />
            <button type="button" onClick={copyMessage}>Copy message</button> <span role="status">{copied}</span>
          </div>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (await onReply(reply)) setReply("");
            }}
          >
            <label htmlFor="reply">Their reply</label>
            <textarea
              id="reply"
              value={reply}
              maxLength={20000}
              onChange={(event) => setReply(event.target.value)}
              placeholder="Paste what the company wrote back"
              required
            />
            <button type="submit" disabled={busy}>{busy ? "Reading the reply" : "Check this reply"}</button>
          </form>
        </div>
      )}

      <details>
        <summary>What the agent did ({current.steps.length} steps)</summary>
        <ol>
          {current.steps.map((step, index) => (
            <li key={index} className={step.accepted ? "" : "refused"}>
              {TOOLS[step.tool] ?? step.tool}: {step.detail}{!step.accepted && step.tool !== "model" && " (refused)"}
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}

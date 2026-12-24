import { useState } from "react";
import type { Answer } from "./api";
import { levelOfLine } from "./marks";

function AnswerItem({ answer }: { answer: Answer }) {
  // One line can support two facts, so show each line once.
  const lines = answer.evidence.filter(
    (line, index, all) => all.findIndex((other) => other.start === line.start) === index,
  );
  return (
    <li className="answer">
      <div className="answer-top">
        <h3>{answer.title}</h3>
        <span className={`result ${answer.level}`}>{answer.label}</span>
      </div>
      <p>{answer.explanation}</p>
      {lines.map((line) => (
        <blockquote key={line.start} className={levelOfLine(answer, line)}>{line.quote}</blockquote>
      ))}
      {answer.details.length > 0 && (
        <dl>
          {answer.details.map((detail) => (
            <div key={detail.name}>
              <dt>{detail.name}</dt>
              <dd>{detail.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="advice">{answer.advice}</p>
    </li>
  );
}

export default function AnswerList({ answers }: { answers: Answer[] }) {
  const [copied, setCopied] = useState("");
  const questions = answers.flatMap((answer) => (answer.ask_company ? [answer.ask_company] : []));

  async function copyQuestions() {
    try {
      await navigator.clipboard.writeText(questions.join("\n"));
      setCopied("Questions copied");
    } catch {
      setCopied("Copying is blocked here. Select the text instead.");
    }
  }

  return (
    <section aria-labelledby="answers-heading">
      <h2 id="answers-heading">Four answers</h2>
      <ul className="answers">
        {answers.map((answer) => (
          <AnswerItem key={answer.question} answer={answer} />
        ))}
      </ul>
      {questions.length > 0 && (
        <div className="questions">
          <h2>Questions to send to the company</h2>
          <ul>
            {questions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
          <button type="button" onClick={copyQuestions}>Copy questions</button>
          <span role="status">{copied}</span>
        </div>
      )}
    </section>
  );
}

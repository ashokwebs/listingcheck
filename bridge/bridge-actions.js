// What other agent sites may use: the listing check, on a text that they send.
// It runs in a hidden frame with no page, keeps nothing, and sees nobody's case.
import { MAX_TEXT, describe, startCase } from "../js/case.js";

export function registerActions(actions) {
  actions.register({
    name: "check_listing",
    description: "Check the text of an internship listing with fixed rules. Returns four answers (company, cost, pay, time) with the exact lines they come from, and the questions to send to the company. Keeps nothing. It never says that a listing is safe.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"], // it works only on the text it is given
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["text"],
      properties: {
        text: { type: "string", minLength: 1, maxLength: MAX_TEXT, description: "The full listing, word for word." },
        freeHoursAWeek: { type: "integer", minimum: 0, maximum: 168, description: "Hours the student has free each week, if they said so." },
      },
    },
    execute: ({ text, freeHoursAWeek }) => {
      const result = startCase(text, freeHoursAWeek ?? null);
      if (!result.ok) return result;
      const { answers, summary, message } = describe(result.case);
      return {
        ok: true,
        summary,
        answers: answers.map(({ question, label, explanation, evidence }) => ({ question, label, explanation, quotes: evidence.map((fact) => fact.quote) })),
        messageToSend: message,
        page: new URL("../index.html", import.meta.url).href,
      };
    },
  });
}

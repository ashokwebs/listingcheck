// The shapes the Python API returns, and the calls to it.

export type Level = "warn" | "ask" | "clear";

export type Evidence = { field: string; quote: string; start: number; end: number; source: "rule" | "model" };

export type Answer = {
  question: string;
  title: string;
  label: string;
  level: Level;
  explanation: string;
  advice: string;
  ask_company: string | null;
  details: { name: string; value: string }[];
  evidence: Evidence[];
};

export type Step = { tool: string; detail: string; accepted: boolean };
export type ReplyNote = { round: number; question: string; verdict: string; quote: string };

/** Everything the agent remembers. The page keeps it and sends it back with each reply. */
export type Case = {
  listing: string;
  answers: Answer[];
  domain_note: string;
  replies: string[];
  notes: ReplyNote[];
  open_questions: Record<string, string>;
  message: string;
  status: "waiting_for_student" | "stop" | "done";
  summary: string;
  steps: Step[];
  model_used: boolean;
};

export type Example = { id: number; title: string; text: string; free_hours: number | null };
export type Status = { model_enabled: boolean; max_characters: number };

async function call<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error("The app could not reach its server. Check that it is running, then try again.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = typeof body?.detail === "string" ? body.detail : "The server could not use that input.";
    throw new Error(message);
  }
  return response.json();
}

export const getStatus = () => call<Status>("/api/status");
export const getExamples = () => call<Example[]>("/api/examples");

const post = <T>(path: string, body: object) =>
  call<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const openCase = (text: string, freeHours: number | null) => post<Case>("/api/case", { text, free_hours: freeHours });
export const sendReply = (current: Case, reply: string) => post<Case>("/api/case/reply", { case: current, reply });

export const readScreenshot = (file: File) =>
  call<{ text: string }>("/api/screenshot", {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: file,
  });

// Cuts the listing into plain and highlighted pieces.
import type { Answer, Evidence, Level } from "./api";

export type Piece = { text: string; level: Level | null; titles: string[] };

const STRENGTH: Record<Level, number> = { clear: 0, ask: 1, warn: 2 };

// A "no fee" line next to a fee is a question. It does not ask for money itself.
export function levelOfLine(answer: Answer, line: Evidence): Level {
  return answer.level === "warn" && line.field === "no_fee" ? "ask" : answer.level;
}

export function splitIntoPieces(listing: string, answers: Answer[]): Piece[] {
  const marks = answers.flatMap((answer) =>
    answer.evidence.map((line) => ({
      start: line.start,
      end: line.end,
      level: levelOfLine(answer, line),
      title: answer.title,
    })),
  );
  // Python counts whole characters. Array.from does the same, so emoji do not shift the marks.
  const characters = Array.from(listing);
  const edges = [...new Set([0, characters.length, ...marks.flatMap((mark) => [mark.start, mark.end])])].sort(
    (a, b) => a - b,
  );

  return edges.slice(0, -1).map((start, index) => {
    const end = edges[index + 1];
    const covering = marks.filter((mark) => mark.start <= start && mark.end >= end);
    const strongest = covering.reduce<Level | null>(
      (best, mark) => (best === null || STRENGTH[mark.level] > STRENGTH[best] ? mark.level : best),
      null,
    );
    return {
      text: characters.slice(start, end).join(""),
      level: strongest,
      titles: [...new Set(covering.map((mark) => mark.title))],
    };
  });
}

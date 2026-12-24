import type { Answer } from "./api";
import { splitIntoPieces } from "./marks";

// React writes every piece as plain text, so HTML inside a listing is never run.
export default function MarkedListing({ listing, answers }: { listing: string; answers: Answer[] }) {
  return (
    <section className="listing" aria-labelledby="listing-heading">
      <h2 id="listing-heading">The listing, with the lines that were used</h2>
      <p className="listing-text">
        {splitIntoPieces(listing, answers).map((piece, index) =>
          piece.level ? (
            <mark key={index} className={piece.level} title={piece.titles.join(" ")}>
              {piece.text}
            </mark>
          ) : (
            piece.text
          ),
        )}
      </p>
      <ul className="legend">
        <li><mark className="warn">Asks for money</mark></li>
        <li><mark className="ask">Ask about this</mark></li>
        <li><mark className="clear">Stated clearly</mark></li>
      </ul>
    </section>
  );
}

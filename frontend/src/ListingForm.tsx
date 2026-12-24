import { useEffect, useState } from "react";
import { getExamples, readScreenshot, type Example, type Status } from "./api";

type Props = {
  status: Status | null;
  busy: boolean;
  onCheck: (text: string, freeHours: number | null) => void;
  onError: (message: string) => void;
};

export default function ListingForm({ status, busy, onCheck, onError }: Props) {
  const [text, setText] = useState("");
  const [freeHours, setFreeHours] = useState("");
  const [examples, setExamples] = useState<Example[]>([]);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    getExamples().then(setExamples).catch(() => setExamples([]));
  }, []);

  async function useScreenshot(file: File | undefined) {
    if (!file) return;
    setReading(true);
    try {
      setText((await readScreenshot(file)).text);
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setReading(false);
    }
  }

  return (
    <form
      className="form"
      onSubmit={(event) => {
        event.preventDefault();
        onCheck(text, freeHours === "" ? null : Number(freeHours));
      }}
    >
      <label htmlFor="listing">Internship listing</label>
      <textarea
        id="listing"
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={status?.max_characters ?? 20000}
        placeholder="Paste the full text here, including the contact details"
        required
      />

      <div className="controls">
        <div>
          <label htmlFor="hours">Hours you have free each week</label>
          <input
            id="hours"
            type="number"
            min={0}
            max={168}
            value={freeHours}
            onChange={(event) => setFreeHours(event.target.value)}
          />
        </div>
        <button type="submit" disabled={busy || reading}>
          {busy ? "Checking the listing" : "Check this listing"}
        </button>
      </div>

      {status?.model_enabled ? (
        <div className="screenshot">
          <label htmlFor="screenshot">Or read it from a screenshot (PNG or JPEG, up to 4 MB)</label>
          <input
            id="screenshot"
            type="file"
            accept="image/png,image/jpeg"
            disabled={reading}
            onChange={(event) => useScreenshot(event.target.files?.[0])}
          />
          <p className="note">
            {reading
              ? "Reading the screenshot"
              : "Compare the text with your screenshot before you check it. Text and screenshots are sent to the language model provider."}
          </p>
        </div>
      ) : (
        <p className="note">Screenshots are off because no language model is set up. Your text is not saved.</p>
      )}

      {examples.length > 0 && (
        <div className="examples">
          <p>Try a made-up example:</p>
          {examples.map((example) => (
            <button
              type="button"
              className="plain"
              key={example.id}
              onClick={() => {
                setText(example.text);
                setFreeHours(example.free_hours === null ? "" : String(example.free_hours));
              }}
            >
              {example.title}
            </button>
          ))}
        </div>
      )}
    </form>
  );
}

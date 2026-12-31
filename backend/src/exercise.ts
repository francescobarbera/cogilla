/** Shapes shared by generate, defence and review, plus the scoring rules. */
export const TRICKS = ["inventato", "generalizzazione", "cifra", "causa", "fonte"] as const;
export type Trick = (typeof TRICKS)[number];

export interface PlantedError {
  sentence: number;
  trick: Trick;
  truth: string;
  /** How someone who never studied the subject can notice it. */
  how: string;
  /** The true sentence that gives it away to whoever thinks about it; null when everyday life is enough. */
  clue: number | null;
}

export interface Contested { attempts: number; conceded: boolean }

/** Everything the server needs between calls. It only ever travels inside the sealed token. */
export interface Exercise {
  id: string;
  /** One-time id of this sealed state: rotated on every reseal, and denylisted once used. */
  jti: string;
  question: string;
  sentences: string[];
  errors: PlantedError[];
  tip: string;
  /** Sentences whose objection was actually sent. Empty until the first Contesta; non-empty means the answer is locked. */
  contested: Record<string, Contested>;
}

export const isLocked = (ex: Exercise) => Object.keys(ex.contested).length > 0;
export const errorAt = (ex: Exercise, i: number) => ex.errors.find(e => e.sentence === i);

export type ReviewItem =
  | { kind: "catch"; sentence: number; text: string; conceded: boolean; reasonRight: boolean; half: boolean; truth: string; how: string; trick: Trick }
  | { kind: "falseAlarm"; sentence: number; text: string }
  | { kind: "missed"; sentence: number; text: string; truth: string; how: string; trick: Trick };

export interface ReviewResult {
  items: ReviewItem[];
  found: number;
  total: number;
  falseAlarms: number;
  halves: number;
}

/**
 * Scoring (design decisions 3, 4 and 10):
 * - only objections that were sent count (unsent reasons never reach the server);
 * - a planted error caught with the right reason (Cogilla conceded) is 1 point;
 *   caught with the wrong reason (Cogilla never conceded) is half a point;
 * - an objection on a true sentence is a false alarm;
 * - planted errors that were not contested are revealed as missed;
 * - uncontested true sentences are not shown.
 */
export function score(ex: Exercise): ReviewResult {
  const items: ReviewItem[] = [];
  let found = 0, falseAlarms = 0, halves = 0;
  ex.sentences.forEach((text, sentence) => {
    const c = ex.contested[String(sentence)];
    const err = errorAt(ex, sentence);
    if (c && c.attempts > 0) {
      if (err) {
        const half = !c.conceded;
        found += half ? 0.5 : 1;
        if (half) halves++;
        items.push({ kind: "catch", sentence, text, conceded: c.conceded, reasonRight: c.conceded, half, truth: err.truth, how: err.how, trick: err.trick });
      } else {
        falseAlarms++;
        items.push({ kind: "falseAlarm", sentence, text });
      }
    } else if (err) {
      items.push({ kind: "missed", sentence, text, truth: err.truth, how: err.how, trick: err.trick });
    }
  });
  return { items, found, total: ex.errors.length, falseAlarms, halves };
}

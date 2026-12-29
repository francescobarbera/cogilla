import type { State } from "./app.js";
import { moodOf, setMood, type Mood } from "./mascot.js";

/*
 * Movement. Five movements, each with one meaning wherever it appears:
 *   arrive = this is new · sweep = this sentence is under suspicion · stamp = you caught her ·
 *   shake = no · fly = the Cogilla who was thinking is the one who answers.
 * Three speeds: quick (buttons, in styles.css), move, react. Nothing waits for a movement to end, each plays once,
 * and the only loop is Cogilla thinking (styles.css). With reduced motion nothing here plays: moods, colours and
 * labels are already in the markup.
 *
 * The app redraws the whole page at each change, so after every redraw this compares what is on screen with what
 * was there before, and moves only what is new.
 */
const MOVE = 240, REACT = 480, EASE = "cubic-bezier(.2,.7,.2,1)";
interface Opt { delay?: number; seen?: boolean }

export interface Stage {
  /** Call before the page is redrawn. */
  before(): void;
  /** Call once the new page is in place and scrolled. */
  after(S: State): void;
}

export function createStage(root: HTMLElement, reduced: () => boolean): Stage {
  const $ = (s: string) => root.querySelector<HTMLElement>(s), $$ = (s: string) => [...root.querySelectorAll<HTMLElement>(s)];
  const donkey = (within: ParentNode | null, s = ".cogilla") => within?.querySelector<SVGElement>(s) ?? null;
  const moving = () => !reduced() && typeof root.animate === "function" && typeof IntersectionObserver === "function";

  /* ---------- movements wait until the player can see them ---------- */
  const waiting = new Map<Element, (() => void)[]>();
  let watcher: IntersectionObserver | null = null;
  function whenSeen(el: Element, f: () => void) {
    watcher ??= new IntersectionObserver(entries => entries.forEach(e => {
      if (!e.isIntersecting) return;
      const todo = waiting.get(e.target) ?? [];
      waiting.delete(e.target); watcher?.unobserve(e.target);
      todo.forEach(run => run());
    }), { rootMargin: "0px 0px -12% 0px", threshold: 0.5 });
    waiting.set(el, [...(waiting.get(el) ?? []), f]);
    watcher.observe(el);
  }
  function play(el: Element | null, frames: Keyframe[], duration: number, { delay = 0, seen = false, easing = EASE }: Opt & { easing?: string } = {}) {
    if (!el || !moving()) return;
    const a = el.animate(frames, { duration, delay, easing, fill: "backwards" });
    if (seen) { a.pause(); whenSeen(el, () => a.play()); }
  }

  /* ---------- the movements ---------- */
  const arrive = (el: Element | null, o?: Opt) => play(el, [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], MOVE, o);
  const highlight = (size: string): Keyframe => ({ backgroundImage: "linear-gradient(var(--orange),var(--orange))", backgroundRepeat: "no-repeat", backgroundColor: "transparent", backgroundSize: size });
  const sweep = (el: Element | null, o?: Opt) => play(el, [highlight("0% 100%"), highlight("100% 100%")], REACT, o);
  const unsweep = (el: Element | null) => play(el, [highlight("100% 100%"), highlight("0% 100%")], MOVE);
  const stamp = (el: Element | null, o?: Opt) => play(el, [
    { opacity: 0, transform: "scale(2.1) rotate(-9deg)", easing: "cubic-bezier(.5,0,.9,.5)" },
    { opacity: 1, transform: "scale(.93) rotate(-3deg)", offset: 0.5 }, { opacity: 1, transform: "none" }], REACT, o);
  const shake = (el: Element | null, o?: Opt) => play(el, [0, -11, 9, -6, 3, 0].map(d => ({ transform: `rotate(${d}deg)`, transformOrigin: "50% 90%" })), REACT, { easing: "ease-in-out", ...o });
  function fly(el: Element | null, from: DOMRect) {
    const to = el?.getBoundingClientRect();
    if (!el || !to?.width) return;
    play(el, [{ transform: `translate(${from.x - to.x}px,${from.y - to.y}px) scale(${from.width / to.width})`, transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }], REACT);
  }
  /** The page is redrawn with the new mood: go back to the old one and move from there. */
  function turn(svg: SVGElement | null, from: Mood | undefined, seen = false) {
    if (!svg || !from || !moving()) return;
    const to = moodOf(svg);
    if (from === to) return;
    setMood(svg, from);
    // Reading the style makes the browser take the old pose as the starting point.
    svg.querySelectorAll(".c-ear,.c-pupil,.c-tilt,.c-lid,.c-mouth").forEach(part => void getComputedStyle(part).transform);
    if (seen) whenSeen(svg, () => setMood(svg, to)); else setMood(svg, to);
  }

  /* ---------- what was on screen before ---------- */
  let screen: State["screen"] | null = null, marked = new Set<string>(), keys = new Set<string>(), moods = new Map<string, Mood>(), asking: DOMRect | null = null;

  function before() {
    const r = screen === "ask" ? donkey(root, ".cogilla--ask")?.getBoundingClientRect() : undefined;
    asking = r && r.bottom > 0 ? r : null;
  }

  function after(S: State) {
    watcher?.disconnect(); waiting.clear(); // the elements of the old page are gone
    const changed = S.screen !== screen, nowKeys = new Set<string>(), nowMoods = new Map<string, Mood>(), nowMarked = new Set<string>();
    const isNew = (key: string) => { nowKeys.add(key); return !keys.has(key); };
    const pose = (key: string, svg: SVGElement | null, seen = false) => { if (svg) { nowMoods.set(key, moodOf(svg)); turn(svg, moods.get(key), seen); } };

    if (S.screen === "answer") {
      if (changed) {
        const head = donkey($(".ai-head"));
        arrive($(".q"));
        if (asking) { fly(head, asking); turn(head, "pensa"); }
        $$(".ai-head > :not(svg), .instr").forEach(el => arrive(el, { delay: 180 }));
        $$(".sentences > li").forEach((el, i) => arrive(el, { delay: 240 + i * 60 }));
        arrive($(".actionbar"), { delay: 240 });
      }
      $$(".sentences > li").forEach((li, i) => {
        const id = String(i), text = li.querySelector(".s-txt");
        if (S.marks[i]) {
          nowMarked.add(id);
          if (!marked.has(id)) { sweep(text); arrive(li.querySelector(".margin-tag"), { delay: MOVE }); }
        } else if (marked.has(id) && !changed) unsweep(text);
      });
      $$(".objection").forEach(el => { if (isNew(el.id)) arrive(el); });
      threads(isNew, pose);
    } else if (changed) $$("#main > *").forEach((el, i) => arrive(el, { delay: Math.min(i, 5) * 60 }));

    if (S.screen === "ask") {
      pose("ask", donkey(root, ".cogilla--ask"));
      const wait = $(".composer > [role=status] > .loading");
      if (wait && isNew("ask-wait")) arrive(wait.parentElement);
    }
    if (S.screen === "review") {
      pose("review", donkey(root, ".cogilla--review"));
      if ($(".score") && isNew("result")) result(changed);
    }
    $$(".notice").forEach(el => { if (isNew(`notice ${el.textContent}`) && !changed) arrive(el); });
    screen = S.screen; keys = nowKeys; moods = nowMoods; marked = nowMarked;
  }

  function threads(isNew: (key: string) => boolean, pose: (key: string, svg: SVGElement | null, seen?: boolean) => void) {
    let replies = 0;
    for (const th of $$(".thread")) {
      th.querySelectorAll(":scope > .msg--you").forEach((el, i) => { if (isNew(`${th.id} you ${i}`)) arrive(el); });
      th.querySelectorAll(":scope > .msg-row").forEach((row, i) => {
        const svg = donkey(row), badge = row.querySelector(".badge"), key = `${th.id} ai ${i}`;
        if (isNew(key)) arrive(row, { delay: 120 });
        pose(key, svg, true);
        if (!badge || !isNew(`${key} reply`)) return;
        const o = { seen: true, delay: 120 * replies++ };
        if (row.querySelector(".badge--ok")) stamp(badge, o); else { shake(svg, o); arrive(badge, o); }
        arrive(row.querySelector(".msg--ai > p"));
      });
      th.querySelectorAll(":scope > .thread-actions, :scope > .field, :scope > .closed-line").forEach(el => { if (isNew(`${th.id} ${el.className}`)) arrive(el, { delay: 200 }); });
    }
  }

  function result(changed: boolean) {
    if (!changed) [...$$(".score > div"), ...$$(".half-note, .week-card, .r-item, .remember, .next")].forEach((el, i) => arrive(el, { delay: Math.min(i, 5) * 60 }));
    const o = { seen: true, delay: MOVE };
    $$(".r-item").forEach(li => {
      const badge = li.querySelector(".badge");
      if (li.classList.contains("catch")) stamp(badge, o);
      else if (li.classList.contains("fa")) shake(badge, o);
      else sweep(li.querySelector(".hl"), o);
    });
  }

  /* ---------- she listens while the player writes a question ---------- */
  const listen = (mood: Mood) => {
    const svg = donkey(root, ".cogilla--ask");
    if (svg && moodOf(svg) !== mood && moodOf(svg) !== "pensa") { setMood(svg, mood); moods.set("ask", mood); }
    return svg;
  };
  root.addEventListener("input", e => {
    const field = e.target as HTMLTextAreaElement;
    if (field.id !== "q") return;
    const svg = listen("ascolta"), look = `${Math.round((field.value.length % 46) / 46 * 12 - 5)}px`; // her eyes follow the line
    svg?.style.setProperty("--look-l", look); svg?.style.setProperty("--look-r", look);
  });
  root.addEventListener("focusout", e => { if ((e.target as HTMLElement).id === "q") listen("base"); });

  return { before, after };
}

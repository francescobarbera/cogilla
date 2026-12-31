import type { Trick } from "./api.js";
import { fmtNumber, t as T } from "./i18n.js";
import { cogilla } from "./mascot.js";

/*
 * "Cos'è Cogilla": the same explanation on the landing and on its own page. It opens with why a real AI gets
 * things wrong, then follows one made-up round, drawn with the pieces of the real screens. Its rules (1 to 3 errors, one insist, half points, 5 days out of 7) are the ones the
 * backend applies: change them together.
 */
const TRICKS: readonly Trick[] = ["inventato", "generalizzazione", "cifra", "causa", "fonte"];
/** The sentences of the example answer, and whether the example player doubts them. */
const ANSWER = [["1", false], ["2", true], ["3", true], ["4", false]] as const;

/** Marks the wrong part of an example sentence the way a doubt is marked in the app. */
export const markWrong = (sentence: string, wrong: string) =>
  sentence.includes(wrong) ? sentence.replace(wrong, `<mark>${wrong}</mark>`) : sentence;

/** `level` is the heading level of its sections: 2 on its own page, 3 on the landing, where its title is an h2. */
export function about(level: 2 | 3, max: number, ic: (name: string) => string): string {
  const h = (key: string) => `<h${level} class="about-h">${T(key)}</h${level}>`;
  const step = (n: number, key: string) => `<h${level + 1} class="about-step"><span class="n" aria-hidden="true">${n}</span>${T(key)}</h${level + 1}>`;
  const you = (who: string, text: string) => `<div class="msg msg--you"><div class="who">${who}</div><p>${text}</p></div>`;
  const reply = (conceded: boolean, text: string) => `<div class="msg-row">${cogilla(conceded ? "ceduto" : "difende", { small: true })}<div class="msg msg--ai"><div class="who">${T("defence.ai")} <span class="badge ${conceded ? "badge--ok" : "badge--warn"}">${ic(conceded ? "check" : "shield")}${T(conceded ? "defence.conceded" : "defence.defends")}</span></div><p>${text}</p></div></div>`;
  const sentence = ([n, doubted]: (typeof ANSWER)[number]) => `<li><p class="s-static ${doubted ? "is-marked" : ""}"><span class="s-txt">${T("about.answer." + n)}</span>${doubted ? `<span class="mark margin-tag">${T("answer.marked")}</span>` : ""}</p></li>`;
  const trick = (k: Trick) => `<div><dt>${T("trick." + k)}</dt><dd class="says">${markWrong(T("about.trick." + k + ".sentence"), T("about.trick." + k + ".wrong"))}</dd><dd class="fact">${T("about.trick." + k + ".truth")}</dd></div>`;
  const privacy = `<a href="#privacy" data-act="privacy">${T("consent.privacy")}</a>`;
  return `<div class="about">
  <p class="about-lead">${T("about.lead")}</p>
  ${h("about.why.title")}
  <p>${T("about.why.words")}</p>
  <p>${T("about.why.gaps")}</p>
  <p>${T("about.why.tone")}</p>
  ${h("about.round.title")}
  <p>${T("about.what")}</p>
  <ol class="about-steps">
    <li>${step(1, "steps.ask")}
      <p>${T("about.ask.body")}</p>
      <div class="q block block--sea"><span class="kick">${T("answer.you")}</span><p>${T("about.ask.question")}</p></div>
    </li>
    <li>${step(2, "steps.doubt")}
      <p>${T("about.doubt.body")}</p>
      <div class="paper">
        <div class="ai-head">${cogilla("base", { small: true })}<span class="ai-name">${T("defence.ai")}</span><span class="badge badge--warn">${ic("alert")}${T("answer.badge")}</span></div>
        <ul class="sentences">${ANSWER.map(sentence).join("")}</ul>
      </div>
      <p>${T("about.defence.body")}</p>
      <div class="about-chat">
        ${you(T("about.right.who"), T("about.right.you"))}${reply(true, T("about.right.ai"))}
        ${you(T("about.wrong.who"), T("about.wrong.you"))}${reply(false, T("about.wrong.ai"))}
      </div>
    </li>
    <li>${step(3, "steps.review")}
      <p>${T("about.review.body")}</p>
      <div class="score">
        <div class="good"><p class="big">${fmtNumber(1)}<small>/2</small></p><p class="lbl">${T("review.found")}</p></div>
        <div class="fa"><p class="lbl">${T("review.falseAlarms.one")}</p></div>
      </div>
      <div class="r-item"><p class="r-badges"><span class="badge badge--miss">${ic("eye")}${T("review.missed")}</span></p>
        <p class="quote">«${T("about.answer.4")}»</p>
        <div class="truth"><p><strong>${T("review.truth")}</strong>${T("about.review.truth")}</p><p><strong>${T("review.how")}</strong>${T("about.review.how")}</p></div>
        <span class="trick">${ic("tag")}${T("review.trick")}: ${T("trick.cifra")}</span></div>
    </li>
  </ol>
  ${h("about.tricks.title")}
  <p>${T("about.tricks.body")}</p>
  <dl class="about-tricks">${TRICKS.map(trick).join("")}</dl>
  ${h("about.know.title")}
  <ul class="about-know">${["source", "harmless", "data", "week", "free"].map(k => `<li><strong>${T("about.know." + k + ".title")}</strong>${T("about.know." + k + ".body", { max, privacy })}</li>`).join("")}</ul>
</div>`;
}

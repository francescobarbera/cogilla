import { about, markWrong } from "./about.js";
import type { Api, DefenceReply, Progress, Quota, Review, WeekSummary } from "./api.js";
import { ApiError } from "./api.js";
import type { Auth, Session } from "./auth.js";
import type { AppConfig } from "./config.js";
import { CREATORS, type Creator } from "./creators.js";
import { fmtNumber, t as T } from "./i18n.js";
import { cogilla, type Mood } from "./mascot.js";
import { createStage } from "./motion.js";
import { canSharePng, drawPagella, savePng, toPng } from "./pagella.js";
import { fmt, progressPage } from "./progress.js";

/*
 * The screens keep the structure of the first mock (design/app.js): one column, the same states and copy keys,
 * driven by the real API. All user-visible text comes from the catalogue; model text (answer, replies,
 * truths, tip) is escaped before rendering. Cogilla (the mascot) is decorative: her mood repeats what the
 * text next to her already says.
 */
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const ic = (n: string, label?: string) => `<svg class="icon" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}><use href="#i-${n}"/></svg>`;
/** Above this, the header shows only the number of domande left: one dot each would not fit. */
const MAX_DOTS = 5;
/** Checked on 28/12/2026 (telefonoamico.it, findahelpline.com). Italy only: review them when adding a language. */
const HELPLINES = [["azzurro", "19696"], ["amico", "02 2327 2327"], ["emergency", "112"]] as const;
const PH = [1, 2, 3, 4, 5].map(n => T("ask.placeholder." + n));

type Screen = "landing" | "consent" | "news" | "ask" | "answer" | "review" | "progress" | "privacy" | "about" | "blocked";
type AskStatus = "idle" | "empty" | "loading" | "rephrase" | "refused" | "self_harm" | "error" | "none" | "limit" | "budget";
type MarkState = "draft" | "pending" | "defended" | "insisting" | "conceded" | "closed" | "gaveup";
interface Round { user: string; ai: string; verdict: "concede" | "defend" }
interface Mark { text: string; rounds: Round[]; state: MarkState; err: boolean; insistText: string }

export interface State {
  screen: Screen; logged: boolean; user: { name: string; givenName: string; email: string; initials: string } | null;
  quota: Quota;
  /** The current week, for the header and the review; null until the server sends it. */
  weekly: WeekSummary | null;
  consentChecked: boolean; consentErr: boolean; consentBusy: boolean; consentSaveErr: boolean;
  /** /me failed: the quota is unknown, so show an error with retry instead of "0 domande". */
  loadError: boolean;
  /** The last generate failed without a confirmed refund. */
  askErrorUnknown: boolean; deleteErr: boolean;
  askText: string; askStatus: AskStatus; question: string; sentences: string[]; token: string;
  marks: Record<number, Mark>; contestHint: boolean; thinking: boolean; actionError: false | "error" | "limit" | "budget";
  /** The day the AI answers again after its budget ran out; empty when unknown. */
  resumes: string;
  review: Review | null; reviewStatus: "idle" | "loading" | "error";
  progress: Progress | null; progressStatus: "idle" | "loading" | "error";
  /** Index of the week shown, the day picked in it, and where "Indietro" goes. */
  week: number; day: string | null; progressPrev: Screen;
  menu: boolean; dialog: "delete" | null; deleting: boolean; toast: string | null; prev: Screen; focus: string | null;
  /** Why the "blocked" screen is shown: 403 identity_unavailable, or a 401 right after a sign-in redirect. */
  blocked: "identity" | "session" | null;
}

export interface AppDeps {
  root: HTMLElement; live: HTMLElement; api: Api; auth: Auth; config: AppConfig; reduceMotion?: boolean;
  /** Holds the once-per-session re-login guard (defaults to sessionStorage). */
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  /** Names in the footer (defaults to CREATORS). */
  creators?: readonly Creator[];
}

/** Set before an automatic sign-in redirect on 401; cleared once /me succeeds. */
const REAUTH_KEY = "da.reauth";

/** The address of the "Cos'è Cogilla" page. */
const ABOUT_HASH = "cos-e-cogilla";
/** Pages to read, reachable from anywhere: "Indietro" leaves them for the screen that was open before. */
const isInfo = (s: Screen) => s === "privacy" || s === "about";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]!.toUpperCase()).join("") || "?";

export function createApp(d: AppDeps) {
  const { root: app, live, api, auth, config } = d;
  const storage = d.storage ?? sessionStorage;
  const creators = d.creators ?? CREATORS;
  const less = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  const reduced = () => d.reduceMotion ?? less?.matches ?? false;
  const stage = createStage(app, reduced);
  const fresh = (): State => ({
    screen: "landing", logged: false, user: null, quota: { left: 0, max: config.dailyLimit, resetAt: "" }, weekly: null, consentChecked: false, consentErr: false, consentBusy: false, consentSaveErr: false, loadError: false, askErrorUnknown: false, resumes: "", deleteErr: false,
    askText: "", askStatus: "idle", question: "", sentences: [], token: "", marks: {}, contestHint: false, thinking: false, actionError: false,
    review: null, reviewStatus: "idle", progress: null, progressStatus: "idle", week: 0, day: null, progressPrev: "ask", menu: false, dialog: null, deleting: false, toast: null, prev: "ask", focus: null, blocked: null
  });
  let S = fresh();
  const mk = (text: string): Mark => ({ text, rounds: [], state: "draft", err: false, insistText: "" });

  /* ---------- common pieces ---------- */
  /** Days played this week: always in sight, and the way into the progress page. */
  const weekPill = () => {
    const w = S.weekly;
    if (!w) return "";
    const days = T(w.played === 1 ? "progress.week.days.one" : "progress.week.days.many", { n: w.played, goal: w.goal });
    return `<button type="button" class="week-pill ${w.won ? "is-won" : ""}" data-act="progress" ${S.screen === "progress" ? 'aria-current="page"' : ""} aria-label="${T(w.won ? "header.week.aria.won" : "header.week.aria", { days })}">${ic(w.won ? "check" : "chart")}<span>${w.won ? T("header.week.won", { n: w.played }) : T("header.week", { n: w.played, goal: w.goal })}</span></button>`;
  };
  const weekCard = () => {
    const w = S.weekly;
    const status = !w ? "" : w.won ? T("review.week.won") : T(w.played === 1 ? "review.week.one" : "review.week.many", { n: w.played, goal: w.goal });
    return `<section class="paper week-card">${status ? `<p>${status}</p>` : ""}<button class="btn btn-secondary btn-sm" type="button" data-act="progress">${ic("chart")}${T("review.progress")}</button></section>`;
  };
  const header = () => !S.logged || !S.user ? "" : `
<header class="top"><div class="wrap">
  <a class="brand" href="#" data-act="home">${cogilla("base", { cls: "cogilla--logo", small: true })}<span class="brand-name">${T("app.name")}</span></a>
  ${weekPill()}
  <span class="counter ${S.quota.left === 0 ? "counter--zero" : ""}"><span class="sr-only">${T(S.quota.left === 1 ? "header.left.aria.one" : "header.left.aria", { n: S.quota.left, max: S.quota.max })}</span>
    ${S.quota.max > MAX_DOTS ? "" : `<span class="dots" aria-hidden="true">${Array.from({ length: S.quota.max }, (_, i) => `<i class="${i < S.quota.left ? "" : "off"}"></i>`).join("")}</span>`}
    <span aria-hidden="true">${T("header.left", { n: S.quota.left, max: S.quota.max })}</span></span>
  <div class="menu-anchor">
    <button class="avatar" type="button" data-act="menu" aria-expanded="${S.menu}" aria-controls="account-menu" aria-label="${esc(T("header.account", { name: S.user.givenName || S.user.name }))}">${esc(S.user.initials)}</button>
    ${S.menu ? `<nav class="menu" id="account-menu" aria-label="${esc(T("header.account", { name: S.user.givenName || S.user.name }))}">
      <div class="menu-who"><strong>${esc(S.user.name)}</strong><span>${esc(S.user.email)}</span></div>
      <button type="button" data-act="progress">${ic("chart")}${T("progress.title")}</button>
      <a href="#cos-e-cogilla" data-act="about">${ic("info")}${T("about.title")}</a>
      <a href="#privacy" data-act="privacy">${ic("shield")}${T("menu.privacy")}</a>
      <button type="button" data-act="logout">${ic("logout")}${T("menu.logout")}</button>
      <button type="button" class="danger" data-act="ask-delete">${ic("trash")}${T("menu.delete")}</button>
    </nav>` : ""}
  </div>
</div></header>`;

  const steps = (cur: "ask" | "doubt" | "review") => {
    const k = ["ask", "doubt", "review"], i = k.indexOf(cur);
    return `<ol class="steps" aria-label="${T("steps.aria")}">${k.map((x, j) =>
      `<li class="${j < i ? "done" : ""}" ${j === i ? 'aria-current="step"' : ""}><span class="n" aria-hidden="true">${j < i ? "✓" : j + 1}</span>${T("steps." + x)}</li>`).join("")}</ol>`;
  };
  /** Shown instead of a refusal when the question suggests self-harm. The numbers are Italian and dial on a phone. */
  const supportNotice = () => `<div class="notice support" id="q-notice" role="status" tabindex="-1">${ic("info")}<div><strong>${T("ask.support.title")}</strong><p>${T("ask.support.body")}</p>
    <ul>${HELPLINES.map(([key, number]) => `<li><a href="tel:${number.replace(/ /g, "")}">${number}</a><span>${T("ask.support." + key)}</span></li>`).join("")}</ul></div></div>`;
  const creator = ({ name, email }: Creator) => email
    ? `<a class="maker" href="mailto:${esc(email)}" aria-label="${T("footer.write", { name: esc(name) })}">${esc(name)}</a>`
    : `<span class="maker">${esc(name)}</span>`;
  const footer = () => `<footer class="foot">
    <p class="makers"><span>${T("footer.madeBy")}</span> ${creators.map(creator).join(` <span>${T("footer.and")}</span> `)}</p>
    <nav class="foot-links" aria-label="${T("footer.links")}"><a href="#cos-e-cogilla" data-act="about" ${S.screen === "about" ? 'aria-current="page"' : ""}>${T("about.title")}</a><a href="#privacy" data-act="privacy">${T("footer.privacy")}</a><a href="#termini" data-act="privacy" data-anchor="termini">${T("footer.terms")}</a></nav>
  </footer>`;
  const errorNotice = (prefix: "answer.error" | "review.error" | "progress.error" | "load.error", retryAct: string) => `<div class="notice notice--warn" role="alert">${ic("alert")}<div><strong>${T(prefix + ".title")}</strong><p>${T(prefix + ".body")}</p>
    <button class="btn btn-secondary btn-sm" type="button" data-act="${retryAct}">${ic("refresh")}${T(prefix + ".retry")}</button></div></div>`;

  const googleButton = () => `<button class="btn btn-accent" type="button" data-act="google">${T("landing.google")}${ic("arrow")}</button>`;

  /* ---------- screens ---------- */
  const V: Record<Screen, () => string> = {
    landing: () => `
<main id="main" class="wrap view landing" tabindex="-1">
  <section class="hero block block--sea">
    <p class="l-name">${T("app.name")}</p>
    <h1>${T("landing.headline.1")} <span class="r">${T("landing.headline.2")}</span></h1>
    <p class="lead">${T("landing.lead")}</p>
    ${cogilla("base", { cls: "cogilla--hero" })}
  </section>
  <figure class="demo" aria-hidden="true">
    <p class="sentence">${markWrong(T("landing.demo.sentence"), T("landing.demo.wrong"))}</p>
    <p class="note"><span class="kick">${T("landing.demo.label")}</span><span>${T("landing.demo.objection")}</span></p>
  </figure>
  <div class="cta">
    ${googleButton()}
    <p class="hint">${T("landing.footnote", { max: S.quota.max })}</p>
  </div>
  <section class="about-home" aria-labelledby="about-h">
    <h2 id="about-h" class="about-title">${T("about.title")}</h2>
    ${about(3, S.quota.max, ic)}
  </section>
  <div class="cta">${googleButton()}</div>
  ${footer()}
</main>`,

    consent: () => {
      const label = T("consent.checkbox", {
        terms: `<a href="#termini" data-act="privacy" data-anchor="termini">${T("consent.terms")}</a>`,
        privacy: `<a href="#privacy" data-act="privacy">${T("consent.privacy")}</a>`
      });
      return `
<main id="main" class="wrap view" tabindex="-1">
  <div class="card consent">
    ${cogilla("base", { cls: "cogilla--card" })}
    <h1 class="consent-title">${T("consent.title")}</h1>
    <p>${T("consent.lead", { name: esc(S.user?.givenName || S.user?.name || "") })}</p>
    <form data-form="consent" novalidate>
      <label class="check ${S.consentErr ? "invalid" : ""}">
        <input type="checkbox" id="consent" ${S.consentChecked ? "checked" : ""} ${S.consentErr ? 'aria-invalid="true" aria-describedby="consent-err"' : ""}>
        <span>${label}</span>
      </label>
      ${S.consentErr ? `<p class="err" id="consent-err">${ic("alert")}${T("consent.error")}</p>` : ""}
      ${S.consentSaveErr ? `<p class="err" id="consent-save-err" role="alert">${ic("alert")}${T("consent.saveError")}</p>` : ""}
      <button class="btn btn-primary btn-block" type="submit" ${S.consentBusy ? "disabled" : ""}>${T("consent.submit")}</button>
    </form>
    <a class="other" href="#" data-act="logout">${T("consent.other")}</a>
  </div>
</main>`;
    },

    news: () => `
<main id="main" class="wrap view" tabindex="-1">
  <div class="card consent">
    ${cogilla("base", { cls: "cogilla--card" })}
    <h1 class="consent-title">${T("news.title")}</h1>
    <p>${T("news.body")}</p>
    <p class="hint">${T("news.privacy", { privacy: `<a href="#privacy" data-act="privacy">${T("consent.privacy")}</a>` })}</p>
    <button class="btn btn-primary btn-block" type="button" data-act="news-seen">${T("news.ok")}</button>
  </div>
</main>`,

    ask: () => {
      const failed = S.loadError, none = !failed && S.quota.left === 0, st: AskStatus = none ? "none" : S.askStatus, busy = st === "loading";
      const notices: Partial<Record<AskStatus, [string, string, string]>> = {
        rephrase: ["info", "info", "ask.rephrase"], refused: ["warn", "alert", "ask.refused"], limit: ["info", "clock", "model.limit"], budget: ["info", "clock", "budget"],
        error: ["warn", "alert", "ask.error"], none: ["info", "clock", "ask.none"] };
      const n = failed ? undefined : notices[st];
      const body = (key: string) => key === "ask.none" ? T("ask.none.body", { max: S.quota.max }) : key === "ask.error" && S.askErrorUnknown ? T("ask.error.unknown.body") : key === "budget" ? budgetBody() : T(key + ".body");
      return `${header()}
<main id="main" class="wrap view ask" tabindex="-1">
  ${steps("ask")}
  <section class="block block--sea ask-hero">
    ${cogilla(busy ? "pensa" : "base", { cls: "cogilla--ask" })}
    <div><h1>${T("ask.title")}</h1><p class="lead">${T("ask.lead")}</p></div>
  </section>
  <form class="composer" data-form="ask" novalidate>
    <div class="field">
      <label for="q">${T("ask.label")}</label>
      <textarea id="q" rows="4" maxlength="300" ${none || busy || failed ? "disabled" : ""} placeholder="${esc(none ? T("ask.none.placeholder") : PH[0])}"
        aria-describedby="q-hint${st === "empty" ? " q-err" : ""}${n || st === "self_harm" ? " q-notice" : ""}" ${st === "empty" ? 'aria-invalid="true"' : ""}>${esc(none ? "" : S.askText)}</textarea>
      ${st === "empty" ? `<p class="err" id="q-err">${ic("alert")}${T("ask.empty")}</p>` : ""}
      <p class="hint" id="q-hint">${T("ask.hint")}</p>
    </div>
    ${n ? `<div class="notice notice--${n[0]}" id="q-notice" role="${st === "error" ? "alert" : "status"}">${ic(n[1])}<div><strong>${T(n[2] + ".title")}</strong><p>${body(n[2])}</p>${st === "rephrase" || st === "refused" ? `<p class="nocharge">${ic("check")}${T("ask.notCharged", { n: S.quota.left, max: S.quota.max })}</p>` : st === "limit" || st === "budget" ? `<p class="nocharge">${ic("check")}${T("ask.notCharged.short")}</p>` : ""}</div></div>` : ""}
    ${st === "self_harm" ? supportNotice() : ""}
    ${failed ? `<div id="q-notice">${errorNotice("load.error", "retry-load")}</div>` : ""}
    ${busy ? `<div role="status"><p class="loading">${T("ask.loading")}</p><div class="skel" aria-hidden="true"><i style="width:92%"></i><i style="width:78%"></i><i style="width:85%"></i></div></div>` : ""}
    <div class="composer-actions">
      ${none || failed ? "<span></span>" : `<p class="cost">${ic("ticket")}${T("ask.cost")} · ${T("header.left", { n: S.quota.left, max: S.quota.max })}</p>`}
      ${st === "error" ? `<button class="btn btn-primary" type="submit">${ic("refresh")}${T("ask.error.retry")}</button>`
        : `<button class="btn btn-primary" type="submit" ${none || busy || failed ? "disabled" : ""}>${T("ask.submit")}${ic("arrow")}</button>`}
    </div>
  </form>
</main>${dialog()}`;
    },

    answer: () => {
      const ms = Object.values(S.marks), drafts = draftEntries();
      const started = isLocked();
      const allDone = started && ms.length > 0 && ms.every(m => ["closed", "gaveup", "conceded"].includes(m.state));
      return `${header()}
<main id="main" class="wrap view" tabindex="-1">
  ${steps("doubt")}
  <div class="q block block--sea"><span class="kick" aria-hidden="true">${T("answer.you")}</span><p><span class="sr-only">${T("answer.you")}: </span>${esc(S.question)}</p></div>
  <section class="answer-section paper" aria-labelledby="ai-h">
    <div>
      <div class="ai-head">${cogilla("base", { small: true })}<span class="ai-name" aria-hidden="true">${T("defence.ai")}</span><h1 id="ai-h" class="sr-only">${T("answer.title")}</h1><span class="badge badge--warn">${ic("alert")}${T("answer.badge")}</span></div>
      ${started ? `<p class="instr locked-hint" id="instr">${ic("lock")}${T("answer.locked")}</p>` : `<p class="instr" id="instr">${T("answer.instructions")} ${T("answer.unmark")}</p>`}
      <ol class="sentences" ${started ? "" : 'aria-describedby="instr"'}>${S.sentences.map((s, i) => sentenceItem(s, i)).join("")}</ol>
    </div>
  </section>
  <div class="actionbar"><div class="row-wrap">
    ${S.actionError === "limit" ? `<div class="notice notice--info" role="status">${ic("clock")}<div><strong>${T("model.limit.title")}</strong><p>${T("model.limit.body")}</p></div></div>` : S.actionError === "budget" ? `<div class="notice notice--info" role="status">${ic("clock")}<div><strong>${T("budget.title")}</strong><p>${budgetBody()} ${T("budget.review")}</p></div></div>` : S.actionError ? errorNotice("answer.error", "retry-action") : ""}
    ${S.contestHint ? `<p class="err" role="alert">${ic("info")}${T("answer.contest.none")}</p>` : ""}
    ${allDone && !drafts.length ? `<div class="notice notice--ok" role="status">${ic("check")}<div><p>${T("defence.allClosed")}</p></div></div>` : ""}
    <div class="row">
      ${drafts.length || !started ? `<button class="btn btn-primary" type="button" data-act="contest" ${S.thinking ? "disabled" : ""}>${ic("flag")}${drafts.length ? T("answer.contest.count", { n: drafts.length }) : T("answer.contest")}</button>
        <button class="btn btn-ghost" type="button" data-act="review" ${S.thinking ? "disabled" : ""}>${T("answer.toReview")}</button>`
      : `<button class="btn btn-primary" type="button" data-act="review" ${S.thinking ? "disabled" : ""}>${T("answer.toReview")}${ic("arrow")}</button>`}
    </div></div></div>
</main>${dialog()}`;
    },

    blocked: () => {
      const session = S.blocked === "session";
      return `
<main id="main" class="wrap view" tabindex="-1">
  <div class="card consent" role="alert">
    ${cogilla("ceduto", { cls: "cogilla--card" })}
    <h1 class="consent-title">${session ? T("session.error.title") : T("identity.title")}</h1>
    <p>${session ? T("session.error.body") : T("identity.body")}</p>
    <button class="btn btn-primary btn-block" type="button" data-act="logout">${T("blocked.logout")}</button>
  </div>
</main>`;
    },

    review: () => {
      // Cogilla looks caught out when at least one error was found, and smug when none was. She replaces the spinner while the result is on its way.
      const reviewHero = (mood: Mood) => `<section class="block block--sea rev-hero"><div><h1>${T("review.title")}</h1><p class="r-q">«${esc(S.question)}»</p></div>${cogilla(mood, { cls: "cogilla--review" })}</section>`;
      if (S.reviewStatus !== "idle" || !S.review) return `${header()}
<main id="main" class="wrap view review" tabindex="-1">
  ${steps("review")}
  ${reviewHero(S.reviewStatus === "error" ? "ceduto" : "pensa")}
  ${S.reviewStatus === "error" ? errorNotice("review.error", "retry-review") : `<div role="status"><p class="loading">${T("answer.thinking")}</p><div class="skel" aria-hidden="true"><i style="width:92%"></i><i style="width:78%"></i></div></div>`}
</main>${dialog()}`;
      const r = S.review;
      // "how" is missing when the answer comes from an older server, for example after a rollback.
      const truthBox = (it: { truth: string; how?: string }) => `<div class="truth"><p><strong>${T("review.truth")}</strong>${esc(it.truth)}</p>${it.how ? `<p><strong>${T("review.how")}</strong>${esc(it.how)}</p>` : ""}</div>`;
      const items = r.items.map(it => {
        if (it.kind === "catch") return `<li class="r-item catch"><p class="r-badges"><span class="badge badge--ok">${ic("check")}${T("review.catch")}</span>${it.half ? ` <span class="badge badge--half">½ ${T("review.half")}</span>` : ""}</p>
          <p class="quote">«${esc(it.text)}»</p>
          <div class="r-facts">
            <div class="${it.conceded ? "yes" : "neutral"}">${ic(it.conceded ? "check" : "shield")}<span>${T(it.conceded ? "review.aiConceded" : "review.aiHeld")}</span></div>
            <div class="${it.reasonRight ? "yes" : "no"}">${ic(it.reasonRight ? "check" : "x")}<span>${T(it.reasonRight ? "review.reasonRight" : "review.reasonOther")}</span></div>
          </div>
          ${truthBox(it)}
          <span class="trick">${ic("tag")}${T("review.trick")}: ${T("trick." + it.trick)}</span></li>`;
        if (it.kind === "falseAlarm") return `<li class="r-item fa"><p class="r-badges"><span class="badge badge--def">${ic("shield")}${T("review.falseAlarm")}</span></p>
          <p class="quote">«${esc(it.text)}»</p>
          <div class="r-facts"><div class="neutral">${ic("shield")}<span>${T("review.aiHeldRight")}</span></div>
          <div class="neutral">${ic("info")}<span>${T("review.sentenceTrue")}</span></div></div></li>`;
        return `<li class="r-item miss"><p class="r-badges"><span class="badge badge--miss">${ic("eye")}${T("review.missed")}</span></p>
        <p class="quote"><span class="hl">«${esc(it.text)}»</span></p>
        ${truthBox(it)}
        <span class="trick">${ic("tag")}${T("review.trick")}: ${T("trick." + it.trick)}</span></li>`;
      });
      const fa = r.falseAlarms;
      const faLbl = fa === 0 ? T("review.falseAlarms.zero") : fa === 1 ? T("review.falseAlarms.one") : T("review.falseAlarms.many", { n: fa });
      return `${header()}
<main id="main" class="wrap view review" tabindex="-1">
  ${steps("review")}
  ${reviewHero(r.found > 0 ? "ceduto" : "furba")}
  <div class="score">
    <div class="good"><p class="big">${fmtNumber(r.found)}<small>/${r.total}</small></p><p class="lbl">${T("review.found")}</p></div>
    <div class="fa"><p class="lbl">${faLbl}</p></div>
  </div>
  ${r.halves ? `<p class="hint half-note">½ ${T("review.halfNote")}</p>` : ""}
  ${weekCard()}
  <ul class="r-list">${items.join("")}</ul>
  <aside class="remember" aria-labelledby="rem-h"><h2 id="rem-h">${ic("bulb")}${T("review.remember")}</h2><p>${esc(r.tip)}</p></aside>
  <div class="next">
    <button class="btn btn-primary" type="button" data-act="new" ${S.quota.left === 0 ? "disabled" : ""}>${ic("plus")}${T("review.new")}</button>
    <p class="hint">${S.quota.left === 0 ? T("ask.none.body", { max: S.quota.max }) : S.quota.left === 1 ? T("review.left.one") : T("review.left", { n: S.quota.left })}</p>
  </div>
</main>${dialog()}`;
    },

    progress: () => `${header()}
<main id="main" class="wrap view review progress" tabindex="-1">
  <a href="#" class="back" data-act="progress-back">${ic("back")}${T("privacy.back")}</a>
  ${S.progress && S.progressStatus === "idle" ? progressPage({ data: S.progress, week: S.week, day: S.day, canShare: canSharePng(), newQuestion: S.progressPrev !== "answer" }, ic)
    : `<h1 class="progress-h">${T("progress.title")}</h1>${S.progressStatus === "error" ? errorNotice("progress.error", "progress") : `<div role="status"><p class="loading"><span class="spinner" aria-hidden="true"></span>${T("progress.loading")}</p></div>`}`}
</main>${dialog()}`,

    about: () => `${header()}
<main id="main" class="wrap view" tabindex="-1">
  <a href="#" class="back" data-act="back">${ic("back")}${T("privacy.back")}</a>
  <section class="block block--sea about-hero"><h1>${T("about.title")}</h1>${cogilla("base", { cls: "cogilla--ask" })}</section>
  ${about(2, S.quota.max, ic)}
  ${!S.logged ? `<div class="cta">${googleButton()}</div>` : S.prev === "ask" ? `<div class="cta"><button class="btn btn-primary" type="button" data-act="back">${T("about.play")}${ic("arrow")}</button></div>` : ""}
  ${footer()}
</main>${dialog()}`,

    privacy: () => {
      const model = config.privacyModel || T("privacy.model"), email = config.contactEmail || T("privacy.contact.email");
      const emailHtml = config.contactEmail ? `<a href="mailto:${esc(email)}">${esc(email)}</a>` : esc(email);
      return `${header()}
<main id="main" class="wrap view prose" tabindex="-1">
  <a href="#" class="back" data-act="back">${ic("back")}${T("privacy.back")}</a>
  <h1 id="privacy">${T("privacy.title")}</h1>
  <p class="meta">${T("privacy.updated")}</p>
  ${["store", "notStore", "ai", "delete", "contact"].map(k => `<h2>${T(`privacy.${k}.title`)}</h2><p>${T(`privacy.${k}.body`, { model: `<code>${esc(model)}</code>`, email: emailHtml })}</p>`).join("")}
  <h2 id="termini" tabindex="-1">${T("privacy.terms.title")}</h2>
  <ul class="terms">${[1, 2, 3, 4, 5].map(i => `<li>${T("privacy.terms." + i, { max: S.quota.max })}</li>`).join("")}</ul>
  ${footer()}
</main>${dialog()}`;
    }
  };

  const dialog = () => `<dialog id="del" aria-labelledby="del-h" aria-describedby="del-b">
  <div class="ic" aria-hidden="true">${ic("trash")}</div>
  <h2 id="del-h">${T("delete.title")}</h2><p id="del-b">${T("delete.body")}</p>
  ${S.deleteErr ? `<p class="err" id="del-err" role="alert">${ic("alert")}${T("delete.error")}</p>` : ""}
  <div class="row"><button class="btn btn-secondary" type="button" data-act="cancel-delete">${T("delete.cancel")}</button><button class="btn btn-danger" type="button" data-act="confirm-delete" ${S.deleting ? "disabled" : ""}>${T("delete.confirm")}</button></div>
</dialog>`;

  const draftEntries = () => Object.entries(S.marks).filter(([, m]) => m.state === "draft").map(([k, m]) => [Number(k), m] as const);
  const isLocked = () => Object.values(S.marks).some(m => m.rounds.length > 0 || m.state === "pending");

  function sentenceItem(text: string, id: number) {
    const m = S.marks[id], on = !!m;
    const label = on ? `<span class="mark margin-tag"><span class="mark-t">${T("answer.marked")}</span></span>` : "";
    if (isLocked()) return `<li><p class="s-static ${on ? "is-marked" : ""}"><span class="s-txt">${esc(text)}</span>${label}</p>${m ? thread(id, m) : ""}</li>`;
    const below = m ? `<div class="objection" id="obj-${id}">
      <label for="t-${id}">${T("answer.objection.label")}</label>
      <textarea id="t-${id}" data-obj="${id}" rows="2" maxlength="280" placeholder="${T("answer.objection.placeholder")}" ${m.err ? `aria-describedby="e-${id}" aria-invalid="true"` : ""}>${esc(m.text)}</textarea>
      ${m.err ? `<p class="err" id="e-${id}">${ic("alert")}${T("answer.objection.empty")}</p>` : ""}
</div>` : "";
    return `<li><button type="button" class="s-btn" data-s="${id}" aria-pressed="${on}" ${on ? `aria-controls="obj-${id}"` : ""}><span class="s-txt">${esc(text)}</span>${label}</button>${below}</li>`;
  }

  function thread(id: number, m: Mark) {
    const out: string[] = [];
    const you = (attempt: number, text: string) => `<div class="msg msg--you"><div class="who">${T("defence.you")} <span class="att">${T("defence.attempt", { n: attempt })}</span></div><p>${esc(text)}</p></div>`;
    m.rounds.forEach((r, i) => {
      out.push(you(i + 1, r.user));
      const c = r.verdict === "concede", last = i === m.rounds.length - 1;
      // Smug once the discussion ends her way, whether or not the sentence is true: the mood must not give it away.
      const mood: Mood = c ? "ceduto" : last && m.state === "insisting" ? "ascolta" : last && (m.state === "closed" || m.state === "gaveup") ? "furba" : "difende";
      out.push(`<div class="msg-row">${cogilla(mood, { small: true })}<div class="msg msg--ai"><div class="who">${T("defence.ai")} <span class="badge ${c ? "badge--ok" : "badge--warn"}">${ic(c ? "check" : "shield")}${T(c ? "defence.conceded" : "defence.defends")}</span></div><p>${esc(r.ai)}</p></div></div>`);
    });
    if (m.state === "pending") out.push(`${you(m.rounds.length + 1, m.rounds.length ? m.insistText : m.text)}<div class="msg-row">${cogilla("pensa", { small: true })}<div class="msg msg--ai"><div class="who">${T("defence.ai")}</div><span class="typing" role="status" aria-label="${T("answer.thinking")}"><i></i><i></i><i></i></span></div></div>`);
    if (m.state === "defended") out.push(`<div class="thread-actions"><button class="btn btn-secondary btn-sm" type="button" data-act="insist" data-id="${id}">${ic("pencil")}${T("defence.insist")}</button><button class="btn btn-ghost btn-sm" type="button" data-act="giveup" data-id="${id}">${T("defence.giveUp")}</button><span class="hint">${T("defence.left")}</span></div>`);
    if (m.state === "insisting") out.push(`<div class="field"><label for="i-${id}" class="label insist-label">${T("defence.insist.label")} · ${T("defence.attempt", { n: 2 })}</label>
      <textarea id="i-${id}" data-ins="${id}" rows="2" maxlength="280" ${m.err ? `aria-invalid="true" aria-describedby="ie-${id}"` : ""}>${esc(m.insistText)}</textarea>
      ${m.err ? `<p class="err" id="ie-${id}">${ic("alert")}${T("defence.insist.empty")}</p>` : ""}
      <div class="thread-actions insist-actions"><button class="btn btn-primary btn-sm" type="button" data-act="send-insist" data-id="${id}" ${S.thinking ? "disabled" : ""}>${T("defence.insist.send")}</button><button class="btn btn-ghost btn-sm" type="button" data-act="cancel-insist" data-id="${id}">${T("defence.insist.cancel")}</button></div></div>`);
    if (m.state === "closed") out.push(`<p class="closed-line">${ic("lock")}${T("defence.closed")}</p>`);
    if (m.state === "gaveup") out.push(`<p class="closed-line">${ic("lock")}${T("defence.gaveUp")}</p>`);
    if (m.state === "conceded") out.push(`<p class="closed-line">${ic("lock")}${T("defence.done")}</p>`);
    return `<div class="thread" id="th-${id}" tabindex="-1">${out.join("")}</div>`;
  }

  /* ---------- render ---------- */
  let phTimer: ReturnType<typeof setInterval> | undefined;
  /** The screen on show: a different one starts from the top, not from where the last one was scrolled to. */
  let shown: Screen | null = null;
  function render() {
    stage.before();
    app.innerHTML = V[S.screen]() + (S.toast ? `<div class="toast" role="status">${ic("check")}${esc(S.toast)}</div>` : "");
    document.title = T("app.name");
    if (shown !== S.screen) { shown = S.screen; document.documentElement.scrollTop = 0; }
    const dlg = document.getElementById("del") as HTMLDialogElement | null;
    if (S.dialog === "delete" && dlg && !dlg.open) {
      if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
      (dlg.querySelector("[data-act=cancel-delete]") as HTMLElement | null)?.focus();
    }
    if (S.focus) { (document.querySelector(S.focus) as HTMLElement | null)?.focus({ preventScroll: false }); S.focus = null; }
    stage.after(S);
    showPagella();
    clearInterval(phTimer);
    const q = document.getElementById("q") as HTMLTextAreaElement | null;
    if (q && !q.disabled && !reduced()) { let i = 0; phTimer = setInterval(() => { i = (i + 1) % PH.length; q.placeholder = PH[i]!; }, 3500); }
  }
  /** The prize of the week shown. It is drawn once per week and copied in when the page is rendered again. */
  let prize: { week: string; canvas: HTMLCanvasElement; png: Promise<Blob> } | null = null;
  function showPagella() {
    const slot = document.getElementById("pagella") as HTMLCanvasElement | null, w = S.progress?.weeks[S.week];
    if (!slot || !w) return;
    const id = JSON.stringify(w);
    if (prize?.week !== id) {
      const canvas = document.createElement("canvas");
      prize = { week: id, canvas, png: drawPagella(canvas, w).then(() => toPng(canvas)) };
      prize.png.catch(() => {});
    }
    const { canvas, png } = prize;
    const copy = () => { slot.width = canvas.width; slot.height = canvas.height; slot.getContext("2d")?.drawImage(canvas, 0, 0); };
    png.then(copy).catch(() => { slot.hidden = true; });
  }
  async function exportPagella(share: boolean) {
    const w = S.progress?.weeks[S.week];
    if (!prize || !w) return;
    const name = `cogilla-${w.start}.png`;
    try {
      const blob = await prize.png;
      if (share) await navigator.share({ files: [new File([blob], name, { type: "image/png" })] });
      else savePng(blob, name);
    } catch (e) {
      if ((e as { name?: string }).name === "AbortError") return; // the share sheet was closed
      prize = null;
      go({ toast: T("pagella.error") });
    }
  }

  const go = (patch: Partial<State>) => { Object.assign(S, patch); render(); };
  const say = (msg: string) => { live.textContent = ""; setTimeout(() => (live.textContent = msg), 30); };

  /* ---------- session ---------- */
  function signedIn(s: Session) {
    S.logged = true;
    S.user = { name: s.name, givenName: s.givenName, email: s.email, initials: initials(s.name || s.email) };
  }
  /**
   * Handles auth failures from any API call; returns true when handled.
   * 401 (no/invalid token): sign in again, but at most once per session before /me succeeds, so a
   * persistent 401 shows an error instead of bouncing through Cognito forever.
   * 403 identity_unavailable (valid token, unusable account): signing in again would not help, so
   * never call login; show an error whose only way out is signing out.
   */
  function authFailure(e: unknown): boolean {
    if (!(e instanceof ApiError)) return false;
    if (e.status === 403 && e.code === "identity_unavailable") block("identity");
    else if (e.status !== 401) return false;
    else if (storage.getItem(REAUTH_KEY)) block("session");
    else { storage.setItem(REAUTH_KEY, "1"); void auth.login(); }
    return true;
  }
  function block(reason: "identity" | "session") {
    go({ screen: "blocked", blocked: reason, menu: false, dialog: null, deleting: false, toast: null, focus: "#main" });
    say(T(reason === "session" ? "session.error.title" : "identity.title"));
  }

  async function start() {
    const flash = auth.takeFlash();
    try { await auth.completeLogin(); } catch { /* fall through to landing */ }
    const s = auth.session();
    const hash = location.hash.slice(1);
    if (!s) {
      S = fresh();
      if (flash) S.toast = T(flash === "deleted" ? "landing.deleted" : "landing.loggedOut");
      if (hash === "privacy" || hash === "termini") return go({ screen: "privacy", prev: "landing", focus: "#" + hash });
      if (hash === ABOUT_HASH) return go({ screen: "about", prev: "landing", focus: "#main" });
      return go({ focus: flash ? "#main" : null });
    }
    signedIn(s);
    return loadMe(hash === "privacy" || hash === "termini" || hash === ABOUT_HASH ? hash : null);
  }

  async function loadMe(anchor: string | null = null, consentJustSaved = false) {
    try {
      const me = await api.me();
      storage.removeItem(REAUTH_KEY);
      S.quota = me.quota;
      S.weekly = me.week ?? null;
      S.loadError = false;
      S.prev = consentJustSaved ? "ask" : !me.consented ? "consent" : me.privacyUpdated ? "news" : "ask";
      if (anchor === ABOUT_HASH) return go({ screen: "about", focus: "#main" });
      if (anchor) return go({ screen: "privacy", focus: "#" + anchor });
      return go({ screen: S.prev, askStatus: "idle", focus: S.prev === "ask" ? "#q" : "#main" });
    } catch (e) {
      if (authFailure(e)) return;
      return go({ screen: "ask", loadError: true, askStatus: "idle", focus: "#q-notice button" });
    }
  }

  /* ---------- actions ---------- */
  async function submitConsent() {
    const box = document.getElementById("consent") as HTMLInputElement | null;
    if (!box?.checked) return go({ consentErr: true, focus: "#consent" });
    go({ consentBusy: true, consentChecked: true, consentSaveErr: false });
    try {
      await api.consent();
    } catch (e) {
      if (authFailure(e)) return;
      return go({ consentBusy: false, consentSaveErr: true, focus: "#consent-save-err" });
    }
    go({ consentErr: false, consentBusy: false, toast: null });
    return loadMe(null, true);
  }

  /** The AI budget of all players together ran out. Keeps the day it comes back, for the notice. */
  function isBudget(e: unknown): boolean {
    if (!(e instanceof ApiError && e.code === "ai_budget")) return false;
    S.resumes = typeof e.body.resumes === "string" ? e.body.resumes : "";
    return true;
  }
  const budgetBody = () => S.resumes ? T("budget.body", { day: fmt(S.resumes, { weekday: "long", day: "numeric", month: "long" }) }) : T("budget.body.unknown");

  async function submitAsk() {
    const v = (document.getElementById("q") as HTMLTextAreaElement | null)?.value.trim() ?? S.askText.trim();
    S.askText = v;
    if (!v) return go({ askStatus: "empty", focus: "#q" });
    go({ askStatus: "loading", askErrorUnknown: false, toast: null }); say(T("ask.loading"));
    try {
      const out = await api.generate(v);
      S.quota = out.quota;
      if (out.status !== "ok") return go({ askStatus: out.status, focus: out.status === "self_harm" ? "#q-notice" : "#q" });
      return go({ screen: "answer", askStatus: "idle", question: v, sentences: out.sentences, token: out.token, marks: {}, contestHint: false, actionError: false, review: null, focus: "#main" });
    } catch (e) {
      if (authFailure(e)) return;
      const q = (e as ApiError).body?.quota as Quota | undefined;
      if (q) S.quota = q;
      if (e instanceof ApiError && e.code === "model_limit") return go({ askStatus: q ? "limit" : "error", askErrorUnknown: !q, focus: "#q-notice" });
      if (isBudget(e)) return go({ askStatus: "budget", focus: "#q-notice" });
      if (e instanceof ApiError && e.status === 429) return go({ askStatus: "none", focus: "#main" });
      // "Non scalata" only when the server confirmed the refund by returning the quota.
      go({ askStatus: "error", askErrorUnknown: !q, focus: "#q-notice" });
      if (!q) await api.me().then(me => go({ quota: me.quota })).catch(() => {});
      return;
    }
  }

  let lastAction: (() => Promise<void>) | null = null;
  function applyReply(r: DefenceReply, user: string, final: boolean) {
    const m = S.marks[r.sentence];
    if (!m) return;
    m.rounds.push({ user, ai: r.reply, verdict: r.concede ? "concede" : "defend" });
    m.state = r.concede ? "conceded" : final ? "closed" : "defended";
    m.insistText = "";
  }

  async function contest() {
    const drafts = draftEntries();
    if (!drafts.length) { S.contestHint = true; return render(); }
    let first: number | null = null;
    drafts.forEach(([k, m]) => { m.err = !m.text.trim(); if (m.err && first === null) first = k; });
    if (first !== null) { S.focus = `#t-${first}`; return render(); }
    const objections = drafts.map(([sentence, m]) => ({ sentence, text: m.text.trim() }));
    drafts.forEach(([, m]) => (m.state = "pending"));
    S.thinking = true; S.actionError = false; S.contestHint = false; render(); say(T("answer.thinking"));
    try {
      const out = await api.contest(S.token, objections);
      S.token = out.token;
      out.replies.forEach(r => applyReply(r, objections.find(o => o.sentence === r.sentence)?.text ?? "", false));
      S.thinking = false; S.focus = `#th-${drafts[0]![0]}`; render();
      say(out.replies.map(r => T(r.concede ? "defence.conceded" : "defence.defends")).join(", "));
    } catch (e) {
      drafts.forEach(([, m]) => (m.state = "draft"));
      if (authFailure(e)) return;
      lastAction = contest;
      go({ thinking: false, actionError: actionFailure(e) });
    }
  }

  /** Each token is single-use: after a failed defence the server hands back a fresh one for the same state. */
  function actionFailure(e: unknown): "error" | "limit" | "budget" {
    const token = (e as ApiError).body?.token;
    if (typeof token === "string" && token) S.token = token;
    return isBudget(e) ? "budget" : e instanceof ApiError && e.code === "model_limit" ? "limit" : "error";
  }

  async function sendInsist(id: number) {
    const m = S.marks[id];
    if (!m) return;
    if (!m.insistText.trim()) { m.err = true; S.focus = `#i-${id}`; return render(); }
    const text = m.insistText.trim();
    m.err = false; m.state = "pending"; S.thinking = true; S.actionError = false; render(); say(T("answer.thinking"));
    try {
      const out = await api.insist(S.token, id, text);
      S.token = out.token;
      applyReply(out.reply, text, true);
      S.thinking = false; render();
      say(T(out.reply.concede ? "defence.conceded" : "defence.closed"));
    } catch (e) {
      m.state = "insisting"; m.insistText = text;
      if (authFailure(e)) return;
      lastAction = () => sendInsist(id);
      go({ thinking: false, actionError: actionFailure(e) });
    }
  }

  async function loadReview() {
    go({ screen: "review", reviewStatus: "loading", focus: "#main" }); say(T("answer.thinking"));
    try {
      const r = await api.review(S.token);
      if (r.week) S.weekly = r.week;
      go({ review: r, reviewStatus: "idle", focus: "#main" });
    } catch (e) {
      if (authFailure(e)) return;
      go({ reviewStatus: "error" });
    }
  }

  async function openProgress() {
    if (S.screen !== "progress") {
      const from = isInfo(S.screen) ? S.prev : S.screen;
      if (from !== "progress") S.progressPrev = from;
    }
    if (location.hash) history.replaceState(null, "", location.pathname);
    go({ screen: "progress", progressStatus: "loading", menu: false, toast: null, focus: "#main" }); say(T("progress.loading"));
    try {
      const p = await api.progress();
      const now = p.weeks.at(-1)!;
      S.weekly = { played: now.daysPlayed, goal: p.goal, won: now.won };
      S.progress = p; S.week = p.weeks.length - 1; S.day = null; S.progressStatus = "idle";
    } catch (e) {
      if (authFailure(e)) return;
      S.progressStatus = "error";
    }
    if (S.screen === "progress") go({ focus: "#main" }); // the user may have left while it was loading
  }

  async function confirmDelete() {
    go({ deleting: true, deleteErr: false });
    try {
      await api.deleteAccount();
      auth.logout("deleted");
    } catch (e) {
      if (authFailure(e)) return;
      go({ deleting: false, deleteErr: true, focus: "[data-act=confirm-delete]" });
    }
  }

  function openPrivacy(anchor?: string) {
    go({ prev: isInfo(S.screen) ? S.prev : S.screen, screen: "privacy", menu: false, focus: anchor ? "#" + anchor : "#main" });
  }
  function openAbout() {
    go({ prev: isInfo(S.screen) ? S.prev : S.screen, screen: "about", menu: false, focus: "#main" });
  }

  /* ---------- events ---------- */
  app.addEventListener("click", e => {
    const target = e.target as HTMLElement;
    const el = target.closest<HTMLElement>("[data-act],[data-s]");
    if (S.menu && !target.closest(".menu-anchor")) { S.menu = false; if (!el) return render(); }
    if (!el) return;
    if (el.dataset.s !== undefined) {
      if (isLocked()) return;
      const id = Number(el.dataset.s);
      if (S.marks[id]) { delete S.marks[id]; S.focus = `[data-s="${id}"]`; } else { S.marks[id] = mk(""); S.focus = `#t-${id}`; }
      S.contestHint = false; return render();
    }
    e.preventDefault();
    const a = el.dataset.act, id = Number(el.dataset.id);
    switch (a) {
      case "home": return go({ screen: S.logged ? "ask" : "landing", menu: false, askStatus: "idle", focus: "#main" });
      case "google": storage.removeItem(REAUTH_KEY); void auth.login(); return;
      case "menu": S.menu = !S.menu; S.focus = S.menu ? "#account-menu a" : ".avatar"; return render();
      case "privacy": history.replaceState(null, "", el.dataset.anchor ? "#termini" : "#privacy"); return openPrivacy(el.dataset.anchor);
      case "about": history.replaceState(null, "", "#" + ABOUT_HASH); return openAbout();
      case "back": history.replaceState(null, "", location.pathname); return go({ screen: S.prev, focus: "#main" });
      case "logout": storage.removeItem(REAUTH_KEY); return auth.logout("loggedOut");
      case "ask-delete": return go({ menu: false, dialog: "delete", deleteErr: false });
      case "cancel-delete": (document.getElementById("del") as HTMLDialogElement | null)?.close?.(); return go({ dialog: null, focus: ".avatar" });
      case "confirm-delete": void confirmDelete(); return;
      case "contest": void contest(); return;
      case "insist": { const m = S.marks[id]; if (m) { m.state = "insisting"; S.focus = `#i-${id}`; } return render(); }
      case "cancel-insist": { const m = S.marks[id]; if (m) { m.state = "defended"; m.err = false; } S.focus = `[data-act=insist][data-id="${id}"]`; return render(); }
      case "giveup": { const m = S.marks[id]; if (m) m.state = "gaveup"; S.focus = `#th-${id} .closed-line`; render(); return say(T("defence.gaveUp")); }
      case "send-insist": void sendInsist(id); return;
      case "retry-action": if (lastAction) void lastAction(); return;
      case "review": void loadReview(); return;
      case "retry-review": void loadReview(); return;
      case "progress": void openProgress(); return;
      case "progress-back": return go({ screen: S.progressPrev, toast: null, focus: "#main" });
      case "week": {
        // The arrows keep the focus so they can be pressed again; at either end it goes to the week's title.
        const next = id < S.week ? id - 1 : id + 1, more = next >= 0 && next < (S.progress?.weeks.length ?? 0);
        return go({ week: id, day: null, toast: null, focus: el.classList.contains("round-btn") && more ? `.week-nav [data-id="${next}"]` : "#week-h" });
      }
      case "day": return go({ day: el.dataset.day!, toast: null, focus: `[data-day="${el.dataset.day}"]` });
      case "pagella-save": void exportPagella(false); return;
      case "pagella-share": void exportPagella(true); return;
      // If saving fails the notice comes back next time: it never stands between the user and the game.
      case "news-seen": api.privacySeen().catch(() => {}); return go({ screen: "ask", askStatus: "idle", focus: "#q" });
      case "retry-load": void loadMe(); return;
      case "new": return go({ screen: "ask", askText: "", askStatus: "idle", marks: {}, token: "", review: null, question: "", sentences: [], focus: "#q" });
    }
  });
  app.addEventListener("submit", e => {
    e.preventDefault();
    const f = (e.target as HTMLElement).dataset.form;
    if (f === "consent") void submitConsent();
    if (f === "ask") void submitAsk();
  });
  app.addEventListener("input", e => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.obj !== undefined) { const m = S.marks[Number(el.dataset.obj)]; if (m) m.text = el.value; }
    if (el.dataset.ins !== undefined) { const m = S.marks[Number(el.dataset.ins)]; if (m) m.insistText = el.value; }
    if (el.id === "q") S.askText = el.value;
    if (el.id === "consent" && el.checked && S.consentErr) go({ consentErr: false, consentChecked: true, focus: "#consent" });
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && S.menu) { S.menu = false; S.focus = ".avatar"; render(); }
  });
  document.addEventListener("close", e => { if ((e.target as HTMLElement).id === "del") S.dialog = null; }, true);
  addEventListener("hashchange", () => {
    const h = location.hash.slice(1);
    if (h === "privacy" || h === "termini") openPrivacy(h === "termini" ? "termini" : undefined);
    if (h === ABOUT_HASH) openAbout();
  });

  return { start, state: () => S, render };
}

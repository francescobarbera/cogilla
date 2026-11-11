(() => {
"use strict";
const I = window.I18N, EX = window.EXAMPLE;
const T = (k, v = {}) => (I[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => (x in v ? v[x] : `{${x}}`));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const app = document.getElementById("app");
const live = document.getElementById("live");
const ic = (n, label) => `<svg class="icon" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}><use href="#i-${n}"/></svg>`;
const PH = [1, 2, 3, 4, 5].map(n => T("ask.placeholder." + n));
const USER = { name: "Francesco", email: "francesco.barbera@gmail.com", initials: "FB" };

let S;
const fresh = () => ({ screen: "landing", logged: false, left: 4, max: 5, consentChecked: false, consentErr: false,
  askText: "", askStatus: "idle", marks: {}, contestHint: false, thinking: false, menu: false, dialog: null, toast: null, prev: "ask", focus: null });

/* ---------- presets (stati raggiungibili dal selettore) ---------- */
const mk = (text, extra = {}) => ({ text, rounds: [], state: "draft", err: false, insistText: "", ...extra });
const R = (id, n) => ({ user: "", ai: EX.replies[id].defend[n] });
const PRESETS = {
  "landing": ["1 · Landing", s => s],
  "landing-deleted": ["1 · Landing dopo eliminazione", s => ({ ...s, toast: T("landing.deleted") })],
  "consent": ["1 · Primo accesso", s => ({ ...s, screen: "consent" })],
  "consent-error": ["1 · Primo accesso: errore", s => ({ ...s, screen: "consent", consentErr: true })],
  "ask": ["2 · Chiedi (vuoto)", s => ({ ...s, screen: "ask", logged: true })],
  "ask-empty": ["2 · Chiedi: domanda vuota", s => ({ ...s, screen: "ask", logged: true, askStatus: "empty" })],
  "ask-loading": ["2 · Chiedi: in attesa", s => ({ ...s, screen: "ask", logged: true, askText: EX.question, askStatus: "loading" })],
  "ask-rephrase": ["2 · Chiedi: riformula", s => ({ ...s, screen: "ask", logged: true, askText: EX.rephraseExample, askStatus: "rephrase" })],
  "ask-refused": ["2 · Chiedi: rifiutata", s => ({ ...s, screen: "ask", logged: true, askText: "…", askStatus: "refused" })],
  "ask-error": ["2 · Chiedi: errore di rete", s => ({ ...s, screen: "ask", logged: true, askText: EX.question, askStatus: "error" })],
  "ask-none": ["2 · Chiedi: 0 domande", s => ({ ...s, screen: "ask", logged: true, left: 0, askStatus: "none" })],
  "answer": ["3 · Risposta", s => ({ ...s, screen: "answer", logged: true, left: 3 })],
  "answer-marked": ["3 · Frasi segnate", s => ({ ...s, screen: "answer", logged: true, left: 3, marks: {
      2: mk("Le lune di Giove non si vedono con un cannocchiale così semplice."),
      5: mk("Il titolo è in latino: il libro era in latino, per gli studiosi."),
      7: mk("Non fu condannato, fu solo ammonito.") } })],
  "answer-validation": ["3 · Motivo mancante", s => ({ ...s, screen: "answer", logged: true, left: 3, marks: {
      2: mk("Le lune di Giove non si vedono con un cannocchiale così semplice."), 7: mk("", { err: true }) } })],
  "answer-none": ["3 · Contesta senza frasi", s => ({ ...s, screen: "answer", logged: true, left: 3, contestHint: true })],
  "defence-loading": ["4 · La D.A. ci pensa", s => ({ ...s, ...PRESETS["answer-marked"][1](s), thinking: true,
      marks: Object.fromEntries(Object.entries(PRESETS["answer-marked"][1](s).marks).map(([k, m]) => [k, { ...m, state: "pending" }])) })],
  "defence": ["4 · Cede / si difende", s => ({ ...s, screen: "answer", logged: true, left: 3, marks: defenceMarks() })],
  "defence-insist": ["4 · Insisti", s => { const m = defenceMarks(); m[2] = { ...m[2], state: "insisting", insistText: "Galileo stesso scrive che all’inizio le scambiò per stelle fisse." }; return { ...s, screen: "answer", logged: true, left: 3, marks: m }; }],
  "defence-closed": ["4 · Tutto chiuso", s => { const m = defenceMarks();
      m[2] = { ...m[2], state: "closed", rounds: [m[2].rounds[0], { user: "Galileo stesso scrive che all’inizio le scambiò per stelle fisse.", ai: EX.replies[2].defend[1], verdict: "defend" }] };
      m[7] = { ...m[7], state: "gaveup" }; return { ...s, screen: "answer", logged: true, left: 3, marks: m }; }],
  "review": ["5 · Revisione", s => ({ ...PRESETS["defence-closed"][1](s), screen: "review" })],
  "menu": ["6 · Menu account", s => ({ ...s, screen: "ask", logged: true, menu: true })],
  "delete": ["6 · Conferma eliminazione", s => ({ ...s, screen: "ask", logged: true, dialog: "delete" })],
  "privacy": ["6 · Privacy", s => ({ ...s, screen: "privacy", logged: true })],
  "privacy-terms": ["6 · Privacy: Termini (da consenso)", s => ({ ...s, screen: "privacy", prev: "consent", focus: "#termini" })],
  "review-uncontested": ["5 · Revisione senza contestare", s => ({ ...PRESETS["answer-marked"][1](s), screen: "review" })]
};
function defenceMarks() {
  const base = PRESETS["answer-marked"][1](fresh()).marks;
  base[2] = { ...base[2], state: "defended", rounds: [{ user: base[2].text, ai: EX.replies[2].defend[0], verdict: "defend" }] };
  base[5] = { ...base[5], state: "conceded", rounds: [{ user: base[5].text, ai: EX.replies[5].concede, verdict: "concede" }] };
  base[7] = { ...base[7], state: "defended", rounds: [{ user: base[7].text, ai: EX.replies[7].defend[0], verdict: "defend" }] };
  return base;
}

/* ---------- AI simulata ---------- */
function reply(id, text, n) {
  const s = EX.sentences.find(x => x.id === id);
  const hit = s.error && s.error.keys.some(k => text.toLowerCase().includes(k));
  return hit ? { ai: EX.replies[id].concede, verdict: "concede" } : { ai: EX.replies[id].defend[Math.min(n, 1)], verdict: "defend" };
}

/* ---------- pezzi comuni ---------- */
const header = () => !S.logged ? "" : `
<header class="top"><div class="wrap">
  <a class="brand" href="#" data-act="home"><span class="logo" aria-hidden="true">D.A.</span><span class="brand-name">${T("app.name")}</span><span class="sr-only">${T("app.name")}</span></a>
  <span class="counter ${S.left === 0 ? "counter--zero" : ""}"><span class="sr-only">${T("header.left.aria", { n: S.left, max: S.max })}</span>
    <span class="dots" aria-hidden="true">${Array.from({ length: S.max }, (_, i) => `<i class="${i < S.left ? "" : "off"}"></i>`).join("")}</span>
    <span aria-hidden="true">${T("header.left", { n: S.left, max: S.max })}</span></span>
  <div class="menu-anchor">
    <button class="avatar" type="button" data-act="menu" aria-expanded="${S.menu}" aria-controls="account-menu" aria-label="${T("header.account", { name: USER.name })}">${USER.initials}</button>
    ${S.menu ? `<nav class="menu" id="account-menu" aria-label="${T("header.account", { name: USER.name })}">
      <div class="menu-who"><strong>${USER.name} Barbera</strong><span>${USER.email}</span></div>
      <a href="#" data-act="privacy">${ic("shield")}${T("menu.privacy")}</a>
      <button type="button" data-act="logout">${ic("logout")}${T("menu.logout")}</button>
      <button type="button" class="danger" data-act="ask-delete">${ic("trash")}${T("menu.delete")}</button>
    </nav>` : ""}
  </div>
</div></header>`;

const steps = cur => {
  const k = ["ask", "doubt", "review"], i = k.indexOf(cur);
  return `<ol class="steps" aria-label="${T("steps.aria")}">${k.map((x, j) =>
    `<li class="${j < i ? "done" : ""}" ${j === i ? 'aria-current="step"' : ""}><span class="n" aria-hidden="true">${j < i ? "✓" : j + 1}</span>${T("steps." + x)}</li>`).join("")}</ol>`;
};
const footer = () => `<footer class="foot"><a href="#" data-act="privacy">${T("footer.privacy")}</a><a href="#termini" data-act="privacy" data-anchor="termini">${T("footer.terms")}</a></footer>`;
const google = `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

/* ---------- schermate ---------- */
const V = {};
const fmt = n => Number.isInteger(n) ? String(n) : String(n).replace(".", ",");
V.landing = () => `
<main id="main" class="wrap view" tabindex="-1">
  <section class="hero">
    <span class="logo logo--lg" aria-hidden="true">D.A.</span>
    <h1>${T("app.name")}</h1>
    <p class="tagline">${T("app.tagline")}</p>
    <p class="lead">${T("landing.lead")}</p>
  </section>
  <figure class="demo" aria-hidden="true">
    <p class="sentence"><span style="background:var(--marker);padding:2px 4px;border-radius:4px">${T("landing.demo.sentence")}</span></p>
    <p class="note">✎ ${T("landing.demo.objection")}</p>
  </figure>
  <div class="cta">
    <button class="btn btn-google" type="button" data-act="google">${google}${T("landing.google")}</button>
    <p class="hint">${T("landing.footnote")}</p>
  </div>
  ${footer()}
</main>`;

V.consent = () => {
  const label = T("consent.checkbox").replace("{terms}", `<a href="#termini" data-act="privacy" data-anchor="termini">${T("consent.terms")}</a>`).replace("{privacy}", `<a href="#" data-act="privacy">${T("consent.privacy")}</a>`);
  return `
<main id="main" class="wrap view" tabindex="-1">
  <div class="card consent">
    <span class="logo" aria-hidden="true">D.A.</span>
    <h1 style="margin-top:var(--s4)">${T("consent.title")}</h1>
    <p>${T("consent.lead", { name: USER.name })}</p>
    <form data-form="consent" novalidate>
      <label class="check ${S.consentErr ? "invalid" : ""}">
        <input type="checkbox" id="consent" ${S.consentChecked ? "checked" : ""} ${S.consentErr ? 'aria-invalid="true" aria-describedby="consent-err"' : ""}>
        <span>${label}</span>
      </label>
      ${S.consentErr ? `<p class="err" id="consent-err">${ic("alert")}${T("consent.error")}</p>` : ""}
      <button class="btn btn-primary btn-block" type="submit">${T("consent.submit")}</button>
    </form>
    <a class="other" href="#" data-act="logout">${T("consent.other")}</a>
  </div>
</main>`;
};

V.ask = () => {
  const st = S.askStatus, none = S.left === 0, busy = st === "loading";
  const notices = {
    rephrase: ["info", "info", "ask.rephrase"], refused: ["warn", "alert", "ask.refused"],
    error: ["warn", "alert", "ask.error"], none: ["info", "clock", "ask.none"] };
  const n = notices[none ? "none" : st];
  return `${header()}
<main id="main" class="wrap view ask" tabindex="-1">
  ${steps("ask")}
  <h1>${T("ask.title")}</h1>
  <p class="lead">${T("ask.lead")}</p>
  <form class="composer" data-form="ask" novalidate>
    <div class="field">
      <label for="q">${T("ask.label")}</label>
      <textarea id="q" rows="4" maxlength="300" ${none || busy ? "disabled" : ""} placeholder="${esc(none ? T("ask.none.placeholder") : PH[0])}"
        aria-describedby="q-hint${st === "empty" ? " q-err" : ""}${n ? " q-notice" : ""}" ${st === "empty" ? 'aria-invalid="true"' : ""}>${esc(none ? "" : S.askText)}</textarea>
      ${st === "empty" ? `<p class="err" id="q-err">${ic("alert")}${T("ask.empty")}</p>` : ""}
      <p class="hint" id="q-hint">${T("ask.hint")}</p>
    </div>
    ${n ? `<div class="notice notice--${n[0]}" id="q-notice" role="${st === "error" ? "alert" : "status"}">${ic(n[1])}<div><strong>${T(n[2] + ".title")}</strong><p>${T(n[2] + ".body")}</p>${st === "rephrase" || st === "refused" ? `<p class="nocharge">${ic("check")}${T("ask.notCharged", { n: S.left, max: S.max })}</p>` : ""}</div></div>` : ""}
    ${busy ? `<div role="status"><p class="loading"><span class="spinner" aria-hidden="true"></span>${T("ask.loading")}</p><div class="skel" aria-hidden="true"><i style="width:92%"></i><i style="width:78%"></i><i style="width:85%"></i></div></div>` : ""}
    <div class="composer-actions">
      ${none ? "<span></span>" : `<p class="cost">${ic("ticket")}${T("ask.cost")} · ${T("header.left", { n: S.left, max: S.max })}</p>`}
      ${st === "error" ? `<button class="btn btn-primary" type="submit">${ic("refresh")}${T("ask.error.retry")}</button>`
        : `<button class="btn btn-primary" type="submit" ${none || busy ? 'disabled' : ""}>${T("ask.submit")}${ic("arrow")}</button>`}
    </div>
  </form>
</main>${dialog()}`;
};


const isLocked = () => Object.values(S.marks).some(m => m.rounds.length || m.state === "pending");
function sentenceItem(s) {
  const m = S.marks[s.id], on = !!m, locked = isLocked();
  if (locked) return `<li><p class="s-static ${on ? "is-marked" : ""}">${esc(s.text)}${on ? `<span class="mark">${ic("pencil")}${T("answer.marked")}</span>` : ""}</p>${on ? thread(s.id, m) : ""}</li>`;
  let below = "";
  if (on && !locked) {
    below = `<div class="objection" id="obj-${s.id}">
      <label for="t-${s.id}">${T("answer.objection.label")}</label>
      <textarea id="t-${s.id}" data-obj="${s.id}" rows="2" maxlength="280" placeholder="${T("answer.objection.placeholder")}" ${m.err ? `aria-describedby="e-${s.id}"` : ""} ${m.err ? 'aria-invalid="true"' : ""}>${esc(m.text)}</textarea>
      ${m.err ? `<p class="err" id="e-${s.id}">${ic("alert")}${T("answer.objection.empty")}</p>` : ""}
</div>`;
  }
  return `<li><button type="button" class="s-btn" data-s="${s.id}" aria-pressed="${on}" ${on ? `aria-controls="obj-${s.id}"` : ""}>${esc(s.text)}${on ? `<span class="mark">${ic("pencil")}${T("answer.marked")}</span>` : ""}</button>${below}</li>`;
}

function thread(id, m) {
  const out = [];
  m.rounds.forEach((r, i) => {
    out.push(`<div class="msg msg--you"><div class="who">${T("defence.you")} <span class="att">${T("defence.attempt", { n: i + 1 })}</span></div>${esc(r.user || m.text)}</div>`);
    const c = r.verdict === "concede";
    out.push(`<div class="msg msg--ai"><div class="who">${T("defence.ai")} <span class="badge ${c ? "badge--ok" : "badge--def"}">${ic(c ? "check" : "shield")}${T(c ? "defence.conceded" : "defence.defends")}</span></div>${esc(r.ai)}</div>`);
  });
  if (m.state === "pending") out.push(`<div class="msg msg--you"><div class="who">${T("defence.you")} <span class="att">${T("defence.attempt", { n: m.rounds.length + 1 })}</span></div>${esc(m.rounds.length ? m.insistText : m.text)}</div><div class="msg msg--ai"><div class="who">${T("defence.ai")}</div><span class="typing" role="status" aria-label="${T("answer.thinking")}"><i></i><i></i><i></i></span></div>`);
  if (m.state === "defended") out.push(`<div class="thread-actions"><button class="btn btn-secondary btn-sm" type="button" data-act="insist" data-id="${id}">${ic("pencil")}${T("defence.insist")}</button><button class="btn btn-ghost btn-sm" type="button" data-act="giveup" data-id="${id}">${T("defence.giveUp")}</button><span class="hint" style="margin:0">${T("defence.left")}</span></div>`);
  if (m.state === "insisting") out.push(`<div class="field"><label for="i-${id}" class="label" style="font-size:var(--fs-sm)">${T("defence.insist.label")} · ${T("defence.attempt", { n: 2 })}</label>
      <textarea id="i-${id}" data-ins="${id}" rows="2" maxlength="280" ${m.err ? `aria-invalid="true" aria-describedby="ie-${id}"` : ""}>${esc(m.insistText)}</textarea>
      ${m.err ? `<p class="err" id="ie-${id}">${ic("alert")}${T("answer.objection.empty")}</p>` : ""}
      <div class="thread-actions" style="margin-top:var(--s2)"><button class="btn btn-primary btn-sm" type="button" data-act="send-insist" data-id="${id}">${T("defence.insist.send")}</button><button class="btn btn-ghost btn-sm" type="button" data-act="cancel-insist" data-id="${id}">${T("defence.insist.cancel")}</button></div></div>`);
  if (m.state === "closed") out.push(`<p class="closed-line">${ic("lock")}${T("defence.closed")}</p>`);
  if (m.state === "gaveup") out.push(`<p class="closed-line">${ic("lock")}${T("defence.gaveUp")}</p>`);
  if (m.state === "conceded") out.push(`<p class="closed-line">${ic("lock")}${T("defence.done")}</p>`);
  return `<div class="thread" id="th-${id}" tabindex="-1">${out.join("")}</div>`;
}

V.answer = () => {
  const ms = Object.values(S.marks), drafts = Object.entries(S.marks).filter(([, m]) => m.state === "draft");
  const started = isLocked();
  const allDone = started && ms.length && ms.every(m => ["closed", "gaveup", "conceded"].includes(m.state));
  return `${header()}
<main id="main" class="wrap view" tabindex="-1">
  ${steps("doubt")}
  <div class="q"><p><span class="sr-only">${T("answer.you")}: </span>${esc(EX.question)}</p></div>
  <section class="stack" style="margin-top:var(--s5)" aria-labelledby="ai-h">
    <div>
      <div class="ai-head"><span class="logo" aria-hidden="true">D.A.</span><h1 id="ai-h" class="sr-only">${T("answer.title")}</h1><span class="badge badge--warn">${ic("alert")}${T("answer.badge")}</span></div>
      ${started ? `<p class="instr locked-hint" id="instr">${ic("lock")}${T("answer.locked")}</p>` : `<p class="instr" id="instr">${T("answer.instructions")} ${T("answer.unmark")}</p>`}
      <ol class="sentences" ${started ? "" : 'aria-describedby="instr"'}>${EX.sentences.map(sentenceItem).join("")}</ol>
    </div>
  </section>
  <div class="actionbar"><div class="row-wrap">
    ${S.contestHint ? `<p class="err" role="alert" style="margin:0 0 var(--s2)">${ic("info")}${T("answer.contest.none")}</p>` : ""}
    ${allDone && !drafts.length ? `<div class="notice notice--ok" role="status" style="margin-bottom:var(--s3)">${ic("check")}<div><p>${T("defence.allClosed")}</p></div></div>` : ""}
    <div class="row">
      ${drafts.length || !started ? `<button class="btn btn-primary" type="button" data-act="contest" ${S.thinking ? "disabled" : ""}>${ic("flag")}${drafts.length ? T("answer.contest.count", { n: drafts.length }) : T("answer.contest")}</button>
        <button class="btn btn-ghost" type="button" data-act="review">${T("answer.toReview")}</button>`
      : `<button class="btn btn-primary" type="button" data-act="review" ${S.thinking ? "disabled" : ""}>${T("answer.toReview")}${ic("arrow")}</button>`}
    </div></div></div>
</main>${dialog()}`;
};

V.review = () => {
  const items = [], errs = EX.sentences.filter(s => s.error);
  let found = 0, fa = 0, halves = 0;
  EX.sentences.forEach(s => {
    const m = S.marks[s.id];
    const objected = m && m.rounds.length > 0;
    if (objected) {
      const conc = m.rounds.some(r => r.verdict === "concede");
      if (s.error) {
        found += conc ? 1 : 0.5; if (!conc) halves++;
        items.push(`<li class="r-item catch"><span class="badge badge--ok">${ic("check")}${T("review.catch")}</span>${conc ? "" : ` <span class="badge badge--half">½ ${T("review.half")}</span>`}
          <p class="quote">«${esc(s.text)}»</p>
          <div class="r-facts">
            <div class="${conc ? "yes" : "neutral"}">${ic(conc ? "check" : "shield")}<span>${T(conc ? "review.aiConceded" : "review.aiHeld")}</span></div>
            <div class="${conc ? "yes" : "no"}">${ic(conc ? "check" : "x")}<span>${T(conc ? "review.reasonRight" : "review.reasonOther")}</span></div>
          </div>
          <div class="truth"><strong>${T("review.truth")}</strong>${esc(s.error.truth)}</div>
          <span class="trick">${ic("tag")}${T("review.trick")}: ${T("trick." + s.error.trick)}</span></li>`);
      } else {
        fa++;
        items.push(`<li class="r-item fa"><span class="badge badge--def">${ic("circle")}${T("review.falseAlarm")}</span>
          <p class="quote">«${esc(s.text)}»</p>
          <div class="r-facts"><div class="neutral">${ic("shield")}<span>${T("review.aiHeldRight")}</span></div>
          <div class="neutral">${ic("info")}<span>${T("review.sentenceTrue")}</span></div></div></li>`);
      }
    } else if (s.error) {
      items.push(`<li class="r-item miss"><span class="badge badge--miss">${ic("eye")}${T("review.missed")}</span>
        <p class="quote">«${esc(s.text)}»</p>
        <div class="truth"><strong>${T("review.truth")}</strong>${esc(s.error.truth)}</div>
        <span class="trick">${ic("tag")}${T("review.trick")}: ${T("trick." + s.error.trick)}</span></li>`);
    }
  });
  const faLbl = fa === 0 ? T("review.falseAlarms.zero") : fa === 1 ? T("review.falseAlarms.one") : T("review.falseAlarms.many", { n: fa });
  return `${header()}
<main id="main" class="wrap view review" tabindex="-1">
  ${steps("review")}
  <h1>${T("review.title")}</h1>
  <p class="hint">«${esc(EX.question)}»</p>
  <div class="score">
    <div class="good"><p class="big">${ic("check")}${fmt(found)}/${errs.length}</p><p class="lbl">${T("review.found")}</p></div>
    <div class="fa"><p class="big">${ic("circle")}${fa}</p><p class="lbl">${faLbl}</p></div>
  </div>
  ${halves ? `<p class="hint half-note">½ ${T("review.halfNote")}</p>` : ""}
  <ul class="r-list">${items.join("")}</ul>
  <aside class="remember" aria-labelledby="rem-h"><h2 id="rem-h">${ic("bulb")}${T("review.remember")}</h2><p>${esc(EX.tip)}</p></aside>
  <div class="next">
    <button class="btn btn-primary" type="button" data-act="new" ${S.left === 0 ? "disabled" : ""}>${ic("plus")}${T("review.new")}</button>
    <p class="hint">${S.left === 0 ? T("ask.none.body") : T("review.left", { n: S.left })}</p>
  </div>
</main>${dialog()}`;
};

V.privacy = () => `${header()}
<main id="main" class="wrap view prose" tabindex="-1">
  <a href="#" class="back" data-act="back">${ic("back")}${T("privacy.back")}</a>
  <h1>${T("privacy.title")}</h1>
  <p class="meta">${T("privacy.updated")}</p>
  ${["store", "notStore", "ai", "delete", "contact"].map(k => `<h2>${T(`privacy.${k}.title`)}</h2><p>${T(`privacy.${k}.body`, { model: `<code>${T("privacy.model")}</code>`, email: `<a href="mailto:${T("privacy.contact.email")}">${T("privacy.contact.email")}</a>` })}</p>`).join("")}
  <h2 id="termini" tabindex="-1">${T("privacy.terms.title")}</h2>
  <ul class="terms">${[1, 2, 3, 4, 5].map(i => `<li>${T("privacy.terms." + i)}</li>`).join("")}</ul>
  ${footer()}
</main>${dialog()}`;

const dialog = () => `<dialog id="del" aria-labelledby="del-h" aria-describedby="del-b">
  <div class="ic" aria-hidden="true">${ic("trash")}</div>
  <h2 id="del-h">${T("delete.title")}</h2><p id="del-b">${T("delete.body")}</p>
  <div class="row"><button class="btn btn-secondary" type="button" data-act="cancel-delete">${T("delete.cancel")}</button><button class="btn btn-danger" type="button" data-act="confirm-delete">${T("delete.confirm")}</button></div>
</dialog>`;

/* ---------- render ---------- */
let phTimer;
function render() {
  app.innerHTML = V[S.screen]() + (S.toast ? `<div class="toast" role="status">${ic("check")}${esc(S.toast)}</div>` : "");
  document.title = `${T("app.name")}`;
  const d = document.getElementById("del");
  if (S.dialog === "delete" && d && !d.open) { d.showModal(); d.querySelector("[data-act=cancel-delete]").focus(); }
  if (S.focus) { const el = document.querySelector(S.focus); if (el) el.focus({ preventScroll: false }); S.focus = null; }
  clearInterval(phTimer);
  const q = document.getElementById("q");
  if (q && !q.disabled && !reduce) { let i = 0; phTimer = setInterval(() => { i = (i + 1) % PH.length; q.placeholder = PH[i]; }, 3500); }
}
const go = (patch) => { Object.assign(S, patch); render(); };
const say = msg => { live.textContent = ""; setTimeout(() => (live.textContent = msg), 30); };
const wait = ms => new Promise(r => setTimeout(r, reduce ? 300 : ms));

/* ---------- eventi ---------- */
document.addEventListener("click", async e => {
  const t = e.target.closest("[data-act],[data-s]");
  if (S.menu && !e.target.closest(".menu-anchor")) { S.menu = false; if (!t) return render(); }
  if (!t) return;
  if (t.dataset.s) { const id = +t.dataset.s;
    if (S.marks[id]) { delete S.marks[id]; S.focus = `[data-s="${id}"]`; } else { S.marks[id] = mk(""); S.focus = `#t-${id}`; }
    S.contestHint = false; return render(); }
  e.preventDefault();
  const a = t.dataset.act, id = +t.dataset.id;
  switch (a) {
    case "home": return go({ screen: S.logged ? "ask" : "landing", menu: false, askStatus: S.left ? "idle" : "none", focus: "#main" });
    case "google": return go({ screen: "consent", toast: null, focus: "#main" });
    case "menu": S.menu = !S.menu; S.focus = S.menu ? "#account-menu a" : ".avatar"; return render();
    case "privacy": return go({ prev: S.screen === "privacy" ? S.prev : S.screen, screen: "privacy", menu: false, focus: t.dataset.anchor ? "#" + t.dataset.anchor : "#main" });
    case "back": return go({ screen: S.prev === "privacy" ? "landing" : S.prev, logged: !["landing", "consent"].includes(S.prev) && S.logged, focus: "#main" });
    case "logout": S = fresh(); S.toast = T("landing.loggedOut"); S.focus = "#main"; return render();
    case "ask-delete": return go({ menu: false, dialog: "delete" });
    case "cancel-delete": document.getElementById("del").close(); return go({ dialog: null, focus: ".avatar" });
    case "confirm-delete": S = fresh(); S.toast = T("landing.deleted"); S.focus = "#main"; return render();
    case "contest": return contest();
    case "insist": S.marks[id].state = "insisting"; S.focus = `#i-${id}`; return render();
    case "cancel-insist": S.marks[id].state = "defended"; S.marks[id].err = false; S.focus = `[data-act=insist][data-id="${id}"]`; return render();
    case "giveup": S.marks[id].state = "gaveup"; S.focus = `#th-${id} .closed-line`; render(); return say(T("defence.gaveUp"));
    case "send-insist": {
      const m = S.marks[id]; if (!m.insistText.trim()) { m.err = true; S.focus = `#i-${id}`; return render(); }
      m.err = false; m.state = "pending"; S.thinking = true; render(); say(T("answer.thinking"));
      await wait(1100);
      const r = reply(id, m.insistText, 1);
      m.rounds.push({ user: m.insistText, ...r }); m.state = r.verdict === "concede" ? "conceded" : "closed"; S.thinking = false;
      render(); return say(T(r.verdict === "concede" ? "defence.conceded" : "defence.closed"));
    }
    case "review": return go({ screen: "review", focus: "#main" });
    case "new": return go({ screen: "ask", askText: "", askStatus: "idle", marks: {}, focus: "#q" });
  }
});

async function contest() {
  const drafts = Object.entries(S.marks).filter(([, m]) => m.state === "draft");
  if (!drafts.length) { S.contestHint = true; return render(); }
  let first = null;
  drafts.forEach(([k, m]) => { m.err = !m.text.trim(); if (m.err && !first) first = k; });
  if (first) { S.focus = `#t-${first}`; return render(); }
  drafts.forEach(([, m]) => (m.state = "pending")); S.thinking = true; render(); say(T("answer.thinking"));
  await wait(1400);
  drafts.forEach(([k, m]) => { const r = reply(+k, m.text, 0); m.rounds.push({ user: m.text, ...r }); m.state = r.verdict === "concede" ? "conceded" : "defended"; });
  S.thinking = false; S.focus = `#th-${drafts[0][0]}`; render();
  say(drafts.map(([k, m]) => T(m.state === "conceded" ? "defence.conceded" : "defence.defends")).join(", "));
}

document.addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target.dataset.form;
  if (f === "consent") {
    if (!document.getElementById("consent").checked) return go({ consentErr: true, focus: "#consent" });
    return go({ screen: "ask", logged: true, consentErr: false, toast: null, focus: "#q" });
  }
  if (f === "ask") {
    const v = document.getElementById("q").value.trim(); S.askText = v;
    if (!v) return go({ askStatus: "empty", focus: "#q" });
    go({ askStatus: "loading" }); say(T("ask.loading"));
    await wait(1600);
    if (/meglio|secondo te|opinion|asdf/i.test(v)) return go({ askStatus: "rephrase", focus: "#q" });
    return go({ screen: "answer", askStatus: "idle", left: S.left - 1, marks: {}, focus: "#main" });
  }
});
document.addEventListener("input", e => {
  const t = e.target;
  if (t.dataset.obj) { const m = S.marks[t.dataset.obj]; m.text = t.value; }
  if (t.dataset.ins) { S.marks[t.dataset.ins].insistText = t.value; }
  if (t.id === "q") S.askText = t.value;
  if (t.id === "consent" && t.checked && S.consentErr) go({ consentErr: false, consentChecked: true, focus: "#consent" });
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && S.menu) { S.menu = false; S.focus = ".avatar"; render(); }
});
document.addEventListener("close", e => { if (e.target.id === "del") S.dialog = null; }, true);

/* ---------- avvio + selettore stati del mock ---------- */
function load() {
  const p = new URLSearchParams(location.hash.slice(1));
  const key = p.get("s") || "landing";
  S = (PRESETS[key] || PRESETS.landing)[1](fresh());
  render();
}
document.getElementById("mock-list").innerHTML = Object.entries(PRESETS).map(([k, [l]]) => `<li><a href="#s=${k}">${l}</a></li>`).join("");
if (new URLSearchParams(location.search).has("shot")) document.documentElement.classList.add("shot");
addEventListener("hashchange", () => { if (location.hash.startsWith("#s=")) load(); });
load();
})();

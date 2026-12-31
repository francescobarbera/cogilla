import { expect, test, type Page } from "@playwright/test";

// Set E2E_SHOTS=1 to save screenshots (test-results/shots) for a visual check against the design mock.
const shot = async (page: Page, name: string) => { if (process.env.E2E_SHOTS) await page.screenshot({ path: `test-results/shots/${name}.png`, fullPage: true }); };

test("main flow: sign-in → consent → ask → mark → contest → insist → review → new question → delete", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("L’AI che sbaglia apposta. Tu la smascheri.");
  await expect(page.locator(".l-name")).toHaveText("Cogilla");
  await expect(page.locator("input[type=password], input[type=email]")).toHaveCount(0);
  await shot(page, "landing");
  // the explanation on the landing is also a page of its own, opened from the footer
  await expect(page.getByRole("heading", { level: 2, name: "Cos’è Cogilla" })).toBeVisible();
  await page.locator(".foot-links").getByRole("link", { name: "Cos’è Cogilla" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Cos’è Cogilla" })).toBeInViewport();
  await shot(page, "about");
  await page.getByRole("link", { name: "Indietro" }).click();
  await page.getByRole("button", { name: "Continua con Google" }).first().click();

  // first sign-in: consent
  await expect(page.getByRole("heading", { name: "Un’ultima cosa" })).toBeVisible();
  await page.getByRole("button", { name: "Inizia" }).click();
  await expect(page.getByText("Spunta la casella per continuare.")).toBeVisible();
  await page.locator("#consent").check();
  await page.getByRole("button", { name: "Inizia" }).click();

  // ask
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sono Cogilla, chiedimi qualcosa");
  const q = page.getByLabel("La tua domanda");
  await expect(q).toBeFocused();
  await expect(page.locator(".counter")).toContainText("5/5 oggi");
  await q.fill("Come ha fatto Galileo a scoprire le lune di Giove?");
  await page.getByRole("button", { name: "Chiedi" }).click();

  // answer
  await expect(page.getByText("Contiene errori voluti")).toBeVisible();
  await expect(page.locator(".counter")).toContainText("4/5 oggi");
  const s = (i: number) => page.locator(`[data-s="${i}"]`);
  await s(2).focus();
  await page.keyboard.press("Enter"); // keyboard marking
  await expect(s(2)).toHaveAttribute("aria-pressed", "true");
  await page.locator("#t-2").fill("Il titolo è in latino: anche il libro era in latino.");
  await s(1).click();
  await page.locator("#t-1").fill("Mi sembra esagerato.");
  await s(0).click();
  await page.locator("#t-0").fill("Non lo costruì lui.");
  await s(3).click();
  await page.locator("#t-3").fill("Questo motivo non lo invio");
  await s(3).click(); // unmark: never sent
  await page.getByRole("button", { name: "Contesta (3)" }).click();

  await shot(page, "answer-locked-pending");
  // locked + defence
  await expect(page.getByText("Non puoi più scegliere altre frasi.")).toBeVisible();
  await expect(page.locator(".s-btn")).toHaveCount(0);
  await expect(page.locator("#th-2")).toContainText("Ha ceduto");
  await expect(page.locator("#th-1")).toContainText("Si difende");
  await page.locator("[data-act=insist][data-id='1']").click();
  await page.locator("#i-1").fill("Davvero, è troppo.");
  await page.locator("[data-act=send-insist][data-id='1']").click();
  await expect(page.locator("#th-1")).toContainText("Discussione chiusa: tentativi finiti");
  await page.locator("[data-act=giveup][data-id='0']").click();
  await expect(page.getByText("Hai finito. Vediamo com’è andata.")).toBeVisible();
  await shot(page, "defence-closed");
  await page.getByRole("button", { name: "Scopri com’è andata" }).click();

  // review
  await expect(page.getByRole("heading", { name: "Com’è andata con Cogilla" })).toBeVisible();
  await expect(page.locator(".score .good .big")).toHaveText("1,5/2");
  await expect(page.getByText("½ Vale mezzo")).toBeVisible();
  await expect(page.getByText("Frase scelta bene, motivo sbagliato")).toBeVisible();
  await expect(page.getByText("1 falso allarme")).toBeVisible();
  await expect(page.locator(".r-item")).toHaveCount(3); // sentence 3 (unsent) is not shown
  await expect(page.locator(".r-item .truth", { hasText: "Come accorgersene" })).toHaveCount(2);
  await expect(page.getByText("Le cifre esagerate sono l’errore che si nota di meno.")).toBeVisible();
  await expect(page.getByText("Ti restano 4 domande oggi.")).toBeVisible();
  await shot(page, "review");

  // the round just finished is in the progress page
  await expect(page.locator(".week-pill")).toHaveText("1/5 giorni");
  await page.locator(".week-card").getByRole("button", { name: "Vedi i tuoi progressi" }).click();
  await expect(page.getByRole("heading", { name: "I tuoi progressi", level: 1 })).toBeVisible();
  await expect(page.locator(".day.is-today.is-played")).toHaveCount(1);
  await expect(page.locator(".rounds")).toHaveText(/Round 1\s*1,5 su 2 errori trovati · 1 falso allarme/);
  await expect(page.locator(".score .good .big")).toHaveText("50%");
  await expect(page.locator(".prize--locked")).toBeVisible();
  await page.getByRole("link", { name: "Indietro" }).click();
  await expect(page.getByRole("heading", { name: "Com’è andata con Cogilla" })).toBeVisible();
  await page.getByRole("button", { name: "Nuova domanda" }).click();

  // non-factual question costs nothing
  await page.getByLabel("La tua domanda").fill("Secondo te è meglio il mare o la montagna?");
  await page.getByRole("button", { name: "Chiedi" }).click();
  await expect(page.getByText("Prova a riformularla")).toBeVisible();
  await expect(page.getByText("Nessuna domanda scalata: ne hai ancora 4 su 5 oggi.")).toBeVisible();
  await shot(page, "ask-rephrase");

  // the content check stops the round, even though the scripted model wrote an answer
  await page.getByLabel("La tua domanda").fill("E2E-ODIO");
  await page.getByRole("button", { name: "Chiedi" }).click();
  await expect(page.getByText("Di questo Cogilla non parla")).toBeVisible();
  await expect(page.locator(".counter")).toContainText("4/5 oggi");
  await page.getByLabel("La tua domanda").fill("E2E-SUPPORTO");
  await page.getByRole("button", { name: "Chiedi" }).click();
  await expect(page.locator(".support")).toBeFocused();
  await expect(page.locator(".support a[href='tel:19696']")).toBeVisible();
  await expect(page.locator(".counter")).toContainText("4/5 oggi");
  await shot(page, "ask-support");

  // privacy terms anchor
  await page.locator(".avatar").click();
  await page.getByRole("link", { name: "Privacy" }).first().click();
  await expect(page.getByText("e2e/model")).toBeVisible();
  await expect(page.locator("#termini")).toHaveText("Termini");
  await page.getByRole("link", { name: "Indietro" }).click();

  // the OpenRouter key never reaches the browser
  const html = await page.content();
  const scripts = await page.evaluate(() => [...document.scripts].map(s => s.src));
  for (const src of scripts) expect(await (await request.get(src)).text()).not.toContain("sk-or-");
  expect(html).not.toContain("sk-or-");

  // delete account
  const jwt = await page.evaluate(() => sessionStorage.getItem("da.idToken"));
  await page.locator(".avatar").click();
  await page.getByRole("button", { name: "Elimina account" }).click();
  await page.getByRole("button", { name: "Elimina per sempre" }).click();
  await expect(page.getByText("Account eliminato.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continua con Google" }).first()).toBeVisible();

  const state = await (await request.get("/__e2e/state")).json();
  expect(state.deletedUsers).toHaveLength(1);
  // the same, still signature-valid JWT is now denied with 403 identity_unavailable (401 is only for a missing/invalid token)
  const after = await request.get("/api/me", { headers: { authorization: `Bearer ${jwt}` } });
  expect(after.status()).toBe(403);
  expect(await after.json()).toEqual({ error: "identity_unavailable" });
  const sub = String(state.deletedUsers[0]).replace(/^Google_/, "");
  // The profile goes; the day's counters stay (keyed by a hash of the Google identity) so delete cannot reset the cap
  expect(Object.entries(state.counts).some(([k, v]) => k.includes("|DAY|") && v === 1)).toBe(true);
  expect(state.consent).not.toContain(sub);
  expect(state.modelAuth).toEqual(["Bearer sk-or-e2e-never-in-browser"]);
  expect(errors).toEqual([]);
});

test("API rejects requests without a valid JWT", async ({ request }) => {
  for (const [method, path] of [["get", "/api/me"], ["get", "/api/progress"], ["post", "/api/exercise"], ["post", "/api/review"], ["delete", "/api/account"]] as const) {
    const res = await request[method](path, { headers: { authorization: "Bearer forged" }, data: method === "get" ? undefined : {} });
    expect(res.status()).toBe(401);
  }
});

test("a valid JWT whose Cognito user has no Google identity gets 403 and an error, not a sign-in loop", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Continua con Google" }).first().click();
  await page.locator("#consent").check();
  await page.getByRole("button", { name: "Inizia" }).click();
  await expect(page.locator("#q")).toBeVisible();
  const before = (await (await request.get("/__e2e/state")).json()).authorizeCalls as number;
  const token = await page.evaluate(() => sessionStorage.getItem("da.idToken"));
  expect((await request.post("/__e2e/unlink-google", { data: { token } })).status()).toBe(200);
  const me = page.waitForResponse(r => r.url().endsWith("/api/me"));
  await page.reload();
  expect((await me).status()).toBe(403);
  await expect(page.getByRole("heading", { name: "Questo account non funziona qui" })).toBeVisible();
  await page.waitForTimeout(500);
  expect((await (await request.get("/__e2e/state")).json()).authorizeCalls).toBe(before);
  await page.getByRole("button", { name: "Esci e riprova" }).click();
  await expect(page.getByText("Hai chiuso la sessione. A presto.")).toBeVisible();
});

test("logout returns to the logged-out landing", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Continua con Google" }).first().click();
  await page.locator("#consent").check();
  await page.getByRole("button", { name: "Inizia" }).click();
  await page.locator(".avatar").click();
  await page.getByRole("button", { name: "Esci" }).click();
  await expect(page.getByText("Hai chiuso la sessione. A presto.")).toBeVisible();
});

test("progress: a won week unlocks the PNG, with no horizontal scroll", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto("/");
  await page.getByRole("button", { name: "Continua con Google" }).first().click();
  await page.locator("#consent").check();
  await page.getByRole("button", { name: "Inizia" }).click();
  await expect(page.locator("#q")).toBeVisible();
  const token = await page.evaluate(() => sessionStorage.getItem("da.idToken"));
  // 14 days in a row up to yesterday: the last full week is always won, whatever today is
  const rounds = Array.from({ length: 14 }, (_, i) => [i + 1, 1, 2, 0, i % 2 ? "cifra" : "fonte"]);
  expect((await request.post("/__e2e/rounds", { data: { token, rounds } })).status()).toBe(200);
  await page.locator(".week-pill").click();
  await page.getByRole("button", { name: "Settimana precedente" }).click();
  await expect(page.getByText("Settimana vinta con 7 giorni")).toBeVisible();
  await expect.poll(() => page.locator("#pagella").evaluate((c: HTMLCanvasElement) => c.width)).toBe(1080);
  await shot(page, "progress-won");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  // the last button must not touch the bottom edge of the page (48px; scrollHeight is rounded, so leave a margin)
  const gap = await page.getByRole("button", { name: "Nuova domanda" }).evaluate(b => document.documentElement.scrollHeight - (b.getBoundingClientRect().bottom + scrollY));
  expect(gap).toBeGreaterThan(40);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Scarica PNG" }).click();
  expect((await download).suggestedFilename()).toMatch(/^cogilla-\d{4}-\d{2}-\d{2}\.png$/);
  expect(errors).toEqual([]);
});

test("with motion on, the page does not fade in again at each tap and nothing blocks the round", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.getByRole("button", { name: "Continua con Google" }).first().click();
  await page.locator("#consent").check();
  await page.getByRole("button", { name: "Inizia" }).click();
  await page.locator("#q").fill("Come ha fatto Galileo a scoprire le lune di Giove?");
  await expect(page.locator(".cogilla--ask")).toHaveAttribute("data-mood", "ascolta");
  await page.getByRole("button", { name: "Chiedi" }).click();
  await page.locator("[data-s='2']").click();
  const moving = await page.evaluate(() => document.getAnimations().map(a => (a.effect as KeyframeEffect).target).filter(el => el?.matches("#main, .q, .sentences > li")).length);
  expect(moving).toBe(0);
  await page.locator("#t-2").fill("È in latino.");
  await page.getByRole("button", { name: "Contesta (1)" }).click();
  await expect(page.locator("#th-2 .cogilla")).toHaveAttribute("data-mood", "ceduto");
  await page.getByRole("button", { name: "Scopri com’è andata" }).click();
  await page.locator(".r-item").last().scrollIntoViewIfNeeded();
  // every movement ends, and leaves the badges in place
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => a.playState === "running").length)).toBe(0);
  await expect(page.locator(".catch .badge").first()).toHaveCSS("opacity", "1");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  expect(errors).toEqual([]);
});

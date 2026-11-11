import "./styles.css";
import { createApi } from "./api.js";
import { createApp } from "./app.js";
import { createAuth } from "./auth.js";
import { readConfig } from "./config.js";
import { setLocale, t } from "./i18n.js";

setLocale("it");
const config = readConfig();
const auth = createAuth(config);
const api = createApi(config, () => auth.session()?.idToken ?? null);
const skip = document.querySelector<HTMLAnchorElement>(".skip");
if (skip) skip.textContent = t("skip");
void createApp({ root: document.getElementById("app")!, live: document.getElementById("live")!, api, auth, config }).start();

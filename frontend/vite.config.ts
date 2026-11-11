import { defineConfig, loadEnv } from "vite";

// Injects the API and Cognito origins into the Content-Security-Policy connect-src.
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), "VITE_"), ...process.env };
  const origin = (u?: string) => { try { return u ? new URL(u).origin : ""; } catch { return ""; } };
  const connect = [origin(env.VITE_API_URL), origin(env.VITE_COGNITO_DOMAIN)].filter(Boolean).join(" ");
  return {
    plugins: [{ name: "csp-connect", transformIndexHtml: (html: string) => html.replace("%CSP_CONNECT%", connect) }],
    server: { fs: { allow: [".."] } },
    test: { environment: "jsdom" }
  };
});

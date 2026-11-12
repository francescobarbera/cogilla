/** Public, build-time configuration (Vite VITE_* vars). Never put secrets here: everything below ends up in the bundle. */
export interface AppConfig {
  apiUrl: string;
  cognitoDomain: string;
  clientId: string;
  redirectUri: string;
  privacyModel: string;
  contactEmail: string;
  /** Daily cap shown before the API reports it (e.g. on the landing). Set from the stack's dailyLimit. */
  dailyLimit: number;
}

/** Same default as the backend (DAILY_LIMIT); the deployed value always comes from VITE_DAILY_LIMIT. */
export const DEFAULT_DAILY_LIMIT = 5;

export function readConfig(env: Record<string, string | undefined> = import.meta.env): AppConfig {
  return {
    apiUrl: (env.VITE_API_URL ?? "").replace(/\/$/, ""),
    cognitoDomain: (env.VITE_COGNITO_DOMAIN ?? "").replace(/\/$/, ""),
    clientId: env.VITE_COGNITO_CLIENT_ID ?? "",
    redirectUri: env.VITE_REDIRECT_URI || `${location.origin}/`,
    privacyModel: env.VITE_PRIVACY_MODEL ?? "",
    contactEmail: env.VITE_CONTACT_EMAIL ?? "",
    dailyLimit: Number.parseInt(env.VITE_DAILY_LIMIT ?? "", 10) || DEFAULT_DAILY_LIMIT
  };
}

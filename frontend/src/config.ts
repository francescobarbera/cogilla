/** Public, build-time configuration (Vite VITE_* vars). Never put secrets here: everything below ends up in the bundle. */
export interface AppConfig {
  apiUrl: string;
  cognitoDomain: string;
  clientId: string;
  redirectUri: string;
  privacyModel: string;
  contactEmail: string;
}

export function readConfig(env: Record<string, string | undefined> = import.meta.env): AppConfig {
  return {
    apiUrl: (env.VITE_API_URL ?? "").replace(/\/$/, ""),
    cognitoDomain: (env.VITE_COGNITO_DOMAIN ?? "").replace(/\/$/, ""),
    clientId: env.VITE_COGNITO_CLIENT_ID ?? "",
    redirectUri: env.VITE_REDIRECT_URI || `${location.origin}/`,
    privacyModel: env.VITE_PRIVACY_MODEL ?? "",
    contactEmail: env.VITE_CONTACT_EMAIL ?? ""
  };
}

import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from "aws-lambda";
import { AdminDeleteUserCommand, AdminGetUserCommand, AdminUserGlobalSignOutCommand, CognitoIdentityProviderClient, DescribeUserPoolCommand, UserNotFoundException } from "@aws-sdk/client-cognito-identity-provider";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { DRAFTS, dailyLimitFromEnv, modelDailyLimitFromEnv, ROUND_MODEL } from "./config.js";
import { googleIdFromIdentities, type Identity, ownerKey } from "./identity.js";
import { logEvent, logUsage } from "./log.js";
import { OpenRouterClient } from "./openrouter.js";
import { RECIPES } from "./recipes.js";
import { ApiError, type Deps, Service, type User } from "./service.js";
import { DynamoUserStore } from "./store.js";
import { deriveKey } from "./token.js";

type Event = APIGatewayProxyEventV2WithJWTAuthorizer;

const json = (statusCode: number, body: unknown): APIGatewayProxyResultV2 => ({
  statusCode,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
  body: JSON.stringify(body)
});

/**
 * Identity comes only from the claims API Gateway's Cognito JWT authorizer has already verified.
 * `clientIds` are the app clients allowed to call: the site and the iPhone app.
 * A request without verified claims is rejected even if the route were misconfigured.
 */
export function userFromEvent(event: Event, clientIds: readonly string[] = []): Pick<User, "sub" | "username"> | null {
  const claims = event.requestContext?.authorizer?.jwt?.claims;
  if (!claims) return null;
  const sub = claims.sub, username = claims["cognito:username"];
  if (typeof sub !== "string" || !sub || typeof username !== "string" || !username) return null;
  if (claims.token_use !== undefined && claims.token_use !== "id") return null;
  if (clientIds.length && !clientIds.includes(String(claims.aud))) return null;
  return { sub, username };
}

const ROUTES: Record<string, (s: Service, u: User, body: unknown) => Promise<unknown>> = {
  "GET /me": (s, u) => s.me(u),
  "POST /consent": (s, u, b) => s.consent(u, b),
  "POST /exercise": (s, u, b) => s.generate(u, b),
  "POST /contest": (s, u, b) => s.contest(u, b),
  "POST /insist": (s, u, b) => s.insist(u, b),
  "POST /review": (s, u, b) => s.review(u, b),
  "GET /progress": (s, u) => s.progress(u),
  "DELETE /account": (s, u) => s.deleteAccount(u)
};

export function createHandler(deps: () => Promise<Deps> | Deps, clientIds: readonly string[] = []) {
  let service: Service | undefined;
  let resolved: Deps | undefined;
  return async (event: Event): Promise<APIGatewayProxyResultV2> => {
    const claimed = userFromEvent(event, clientIds);
    if (!claimed) return json(401, { error: "unauthorized" });
    const route = ROUTES[event.routeKey];
    if (!route) return json(404, { error: "not_found" });
    let body: unknown = undefined;
    if (event.body) {
      if (event.body.length > 16_384) return json(413, { error: "too_large" });
      try {
        body = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body);
      } catch {
        return json(400, { error: "invalid_json" });
      }
    }
    try {
      const d = (resolved ??= await deps());
      service ??= new Service(d);
      // Fail closed: the user must still exist in Cognito with the same sub (a deleted user's JWT stays
      // signature-valid until it expires) and must have a Google identity to key the daily caps on.
      // The JWT itself is valid here, so this is 403 identity_unavailable, not 401: signing in again
      // would not help, and the frontend must not loop through Cognito. A Cognito error is a 500.
      const current = await d.identity.lookup(claimed.username);
      if (!current || current.sub !== claimed.sub || !current.googleId) return json(403, { error: "identity_unavailable" });
      const user: User = { ...claimed, owner: ownerKey(current.googleId) };
      return json(200, await route(service, user, body));
    } catch (e) {
      if (e instanceof ApiError) return json(e.status, { error: e.code, ...e.body });
      logEvent("unhandled", (e as { name?: string }).name);
      return json(500, { error: "internal" });
    }
  };
}

/* ---------- production wiring (env only; keys are fetched at runtime, never logged) ---------- */
const ssm = new SSMClient({});
const parameterCache = new Map<string, Promise<string>>();
/** An encrypted value in Parameter Store, by "name:version" (tofu/api.tf). */
function parameter(name: string | undefined): Promise<string> {
  if (!name) return Promise.reject(new Error("parameter_not_configured"));
  let p = parameterCache.get(name);
  if (!p) {
    p = ssm.send(new GetParameterCommand({ Name: name, WithDecryption: true })).then(out => {
      if (!out.Parameter?.Value) throw new Error("parameter_empty");
      return out.Parameter.Value;
    });
    p.catch(() => parameterCache.delete(name));
    parameterCache.set(name, p);
  }
  return p;
}

function productionDeps(): Deps {
  const env = process.env;
  const cognito = new CognitoIdentityProviderClient({});
  let key: Promise<Buffer> | undefined;
  const apiKey = () => parameter(env.OPENROUTER_KEY_PARAMETER);
  const strong = new OpenRouterClient({ model: env.ROUND_MODEL ?? ROUND_MODEL, effort: "low", apiKey });
  return {
    store: new DynamoUserStore(env.TABLE_NAME ?? ""),
    dailyLimit: dailyLimitFromEnv(env.DAILY_LIMIT),
    modelDailyLimit: modelDailyLimitFromEnv(env.MODEL_DAILY_LIMIT),
    llm: new OpenRouterClient({ model: env.OPENROUTER_MODEL ?? "", apiKey }),
    writer: strong, chooser: strong, defender: strong, drafts: DRAFTS, recipes: RECIPES.map(r => r.text),
    // A failed load is not kept: the next request fetches the key again.
    tokenKey: () => (key ??= parameter(env.TOKEN_KEY_PARAMETER).then(deriveKey).catch((e: unknown) => { key = undefined; throw e; })),
    identity: cognitoIdentity(cognito, env.USER_POOL_ID ?? "")
  };
}

export function cognitoIdentity(cognito: CognitoIdentityProviderClient, userPoolId: string): Identity {
  const ignoreMissing = (e: unknown) => { if (!(e instanceof UserNotFoundException)) throw e; };
  return {
    async lookup(username) {
      try {
        const out = await cognito.send(new AdminGetUserCommand({ UserPoolId: userPoolId, Username: username }));
        if (out.Enabled === false) return null;
        const attr = (n: string) => out.UserAttributes?.find(a => a.Name === n)?.Value;
        const sub = attr("sub");
        if (!sub) return null;
        return { sub, googleId: googleIdFromIdentities(attr("identities")) ?? "" };
      } catch (e) {
        if (e instanceof UserNotFoundException) return null;
        throw e;
      }
    },
    signOut: username => cognito.send(new AdminUserGlobalSignOutCommand({ UserPoolId: userPoolId, Username: username })).then(() => undefined, ignoreMissing),
    remove: username => cognito.send(new AdminDeleteUserCommand({ UserPoolId: userPoolId, Username: username })).then(() => undefined, ignoreMissing)
  };
}

/** Logs how many accounts exist, for the dashboard: only the total, which Cognito keeps by itself. */
export async function countUsers(cognito: CognitoIdentityProviderClient, userPoolId: string): Promise<void> {
  try {
    const out = await cognito.send(new DescribeUserPoolCommand({ UserPoolId: userPoolId }));
    logUsage("registered_users", { count: out.UserPool?.EstimatedNumberOfUsers });
  } catch (e) {
    logEvent("count_failed", (e as { name?: string }).name);
  }
}

const api = createHandler(productionDeps, (process.env.USER_POOL_CLIENT_IDS ?? "").split(",").filter(Boolean));

/** The hourly schedule in tofu/monitoring.tf sends `task`. Requests from the internet cannot: API Gateway builds their event. */
export const handler = async (event: Event | { task: "count_users" }): Promise<APIGatewayProxyResultV2 | void> =>
  "task" in event ? countUsers(new CognitoIdentityProviderClient({}), process.env.USER_POOL_ID ?? "") : api(event);

import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from "aws-lambda";
import { AdminDeleteUserCommand, CognitoIdentityProviderClient, UserNotFoundException } from "@aws-sdk/client-cognito-identity-provider";
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { dailyLimitFromEnv } from "./config.js";
import { logEvent } from "./log.js";
import { OpenRouterClient } from "./openrouter.js";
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
 * A request without verified claims is rejected even if the route were misconfigured.
 */
export function userFromEvent(event: Event, expectedClientId?: string): User | null {
  const claims = event.requestContext?.authorizer?.jwt?.claims;
  if (!claims) return null;
  const sub = claims.sub, username = claims["cognito:username"];
  if (typeof sub !== "string" || !sub || typeof username !== "string" || !username) return null;
  if (claims.token_use !== undefined && claims.token_use !== "id") return null;
  if (expectedClientId && claims.aud !== expectedClientId) return null;
  return { sub, username };
}

const ROUTES: Record<string, (s: Service, u: User, body: unknown) => Promise<unknown>> = {
  "GET /me": (s, u) => s.me(u),
  "POST /consent": (s, u, b) => s.consent(u, b),
  "POST /exercise": (s, u, b) => s.generate(u, b),
  "POST /contest": (s, u, b) => s.contest(u, b),
  "POST /insist": (s, u, b) => s.insist(u, b),
  "POST /review": (s, u, b) => s.review(u, b),
  "DELETE /account": (s, u) => s.deleteAccount(u)
};

export function createHandler(deps: () => Promise<Deps> | Deps, expectedClientId?: string) {
  let service: Service | undefined;
  return async (event: Event): Promise<APIGatewayProxyResultV2> => {
    const user = userFromEvent(event, expectedClientId);
    if (!user) return json(401, { error: "unauthorized" });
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
      service ??= new Service(await deps());
      return json(200, await route(service, user, body));
    } catch (e) {
      if (e instanceof ApiError) return json(e.status, { error: e.code, ...e.body });
      logEvent("unhandled", (e as { name?: string }).name);
      return json(500, { error: "internal" });
    }
  };
}

/* ---------- production wiring (env only; secrets are fetched at runtime, never logged) ---------- */
const secrets = new SecretsManagerClient({});
const secretCache = new Map<string, Promise<string>>();
function secret(arn: string | undefined, field?: string): Promise<string> {
  if (!arn) return Promise.reject(new Error("secret_not_configured"));
  const key = `${arn}#${field ?? ""}`;
  let p = secretCache.get(key);
  if (!p) {
    p = secrets.send(new GetSecretValueCommand({ SecretId: arn })).then(out => {
      const raw = out.SecretString ?? "";
      if (!field) return raw;
      const v = (JSON.parse(raw) as Record<string, unknown>)[field];
      if (typeof v !== "string") throw new Error("secret_field_missing");
      return v;
    });
    p.catch(() => secretCache.delete(key));
    secretCache.set(key, p);
  }
  return p;
}

function productionDeps(): Deps {
  const env = process.env;
  const cognito = new CognitoIdentityProviderClient({});
  let key: Promise<Buffer> | undefined;
  return {
    store: new DynamoUserStore(env.TABLE_NAME ?? ""),
    dailyLimit: dailyLimitFromEnv(env.DAILY_LIMIT),
    llm: new OpenRouterClient({ model: env.OPENROUTER_MODEL ?? "", apiKey: () => secret(env.OPENROUTER_SECRET_ARN, env.OPENROUTER_SECRET_FIELD || undefined) }),
    // A failed load is not kept: the next request fetches the secret again.
    tokenKey: () => (key ??= secret(env.TOKEN_SECRET_ARN).then(deriveKey).catch((e: unknown) => { key = undefined; throw e; })),
    deleteIdentity: async username => {
      try {
        await cognito.send(new AdminDeleteUserCommand({ UserPoolId: env.USER_POOL_ID, Username: username }));
      } catch (e) {
        if (!(e instanceof UserNotFoundException)) throw e;
      }
    }
  };
}

export const handler = createHandler(productionDeps, process.env.USER_POOL_CLIENT_ID);

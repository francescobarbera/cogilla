import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { DaStack, KEPT_TYPES } from "../lib/stack.js";

const config = {
  googleClientId: "dummy.apps.googleusercontent.com",
  googleOAuthSecretName: "cogilla/google-oauth",
  openrouterSecretName: "cogilla/openrouter",
  openrouterModel: "vendor/model",
  cognitoDomainPrefix: "da-test",
  contactEmail: "privacy@example.com",
  dailyLimit: 5,
  extraOrigins: []
};

function synth(over = {}) {
  const app = new App({ context: { "aws:cdk:bundling-stacks": [] } });
  const stack = new DaStack(app, "T", { env: { region: "eu-west-1" }, config: { ...config, ...over } });
  return { stack, t: Template.fromStack(stack) };
}

describe("DaStack", () => {
  const { stack, t } = synth();
  const json = JSON.stringify(t.toJSON());

  it("deploys to eu-west-1", () => expect(stack.region).toBe("eu-west-1"));

  it("uses Google as the only identity provider, code flow, no client secret", () => {
    t.resourceCountIs("AWS::Cognito::UserPoolIdentityProvider", 1);
    t.hasResourceProperties("AWS::Cognito::UserPoolIdentityProvider", { ProviderType: "Google" });
    t.hasResourceProperties("AWS::Cognito::UserPoolClient", {
      SupportedIdentityProviders: ["Google"],
      AllowedOAuthFlows: ["code"],
      GenerateSecret: false
    });
    t.hasResourceProperties("AWS::Cognito::UserPool", { AdminCreateUserConfig: { AllowAdminCreateUserOnly: true } });
  });

  it("gives the iPhone app its own client, without a secret, that comes back only to the app", () => {
    const clients = t.findResources("AWS::Cognito::UserPoolClient");
    const [iosId, ios] = Object.entries(clients).find(([, r]) => (r.Properties.CallbackURLs as unknown[]).includes("cogilla://signin"))!;
    expect(Object.keys(clients)).toHaveLength(2);
    expect(ios.Properties).toMatchObject({ CallbackURLs: ["cogilla://signin"], GenerateSecret: false, AllowedOAuthFlows: ["code"], SupportedIdentityProviders: ["Google"] });
    const authorizer = Object.values(t.findResources("AWS::ApiGatewayV2::Authorizer"))[0]!.Properties;
    expect(authorizer.JwtConfiguration.Audience).toContainEqual({ Ref: iosId });
    const fn = Object.values(t.findResources("AWS::Lambda::Function")).find(r => r.Properties.Environment?.Variables?.USER_POOL_CLIENT_IDS)!;
    expect(JSON.stringify(fn.Properties.Environment.Variables.USER_POOL_CLIENT_IDS)).toContain(iosId);
  });

  it("protects every API route with the Cognito JWT authorizer", () => {
    const routes = t.findResources("AWS::ApiGatewayV2::Route");
    const keys = Object.values(routes).map(r => r.Properties.RouteKey).sort();
    expect(keys).toEqual(["DELETE /account", "GET /me", "GET /progress", "POST /consent", "POST /contest", "POST /exercise", "POST /insist", "POST /review"]);
    for (const r of Object.values(routes)) expect(r.Properties.AuthorizationType).toBe("JWT");
    t.hasResourceProperties("AWS::ApiGatewayV2::Authorizer", { AuthorizerType: "JWT" });
  });

  it("passes model id and limit as env, and secrets only as ARNs", () => {
    t.hasResourceProperties("AWS::Lambda::Function", {
      Environment: { Variables: Match.objectLike({ OPENROUTER_MODEL: "vendor/model", DAILY_LIMIT: "5", MODEL_DAILY_LIMIT: "100", OPENROUTER_SECRET_ARN: Match.anyValue(), TOKEN_SECRET_ARN: Match.anyValue() }) }
    });
    expect(json).not.toMatch(/OPENROUTER_API_KEY|sk-or-/);
    // Google client secret is a CloudFormation dynamic reference, not a literal
    expect(json).toContain("{{resolve:secretsmanager:cogilla/google-oauth:SecretString:clientSecret::}}");
  });

  it("gives the Lambda least-privilege DynamoDB, secret and Cognito access", () => {
    const policies = Object.values(t.findResources("AWS::IAM::Policy"));
    const statements = policies.flatMap(p => p.Properties.PolicyDocument.Statement as { Action: string | string[] }[]);
    const actions = statements.flatMap(s => ([] as string[]).concat(s.Action));
    expect(actions).toEqual(expect.arrayContaining(["dynamodb:UpdateItem", "dynamodb:Query", "dynamodb:BatchWriteItem", "cognito-idp:AdminDeleteUser", "cognito-idp:AdminGetUser", "cognito-idp:AdminUserGlobalSignOut", "secretsmanager:GetSecretValue"]));
    expect(actions.some(a => a.endsWith(":*") || a === "*")).toBe(false);
    expect(actions).not.toContain("dynamodb:Scan");
  });

  it("stores only a counter/profile table with TTL; no exercise storage", () => {
    t.resourceCountIs("AWS::DynamoDB::Table", 1);
    t.hasResourceProperties("AWS::DynamoDB::Table", { TimeToLiveSpecification: { AttributeName: "ttl", Enabled: true }, BillingMode: "PAY_PER_REQUEST" });
  });

  it("backs the table up for the 7 days the privacy page states", () => {
    t.hasResourceProperties("AWS::DynamoDB::Table", { PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true, RecoveryPeriodInDays: 7 } });
    const texts = JSON.parse(readFileSync(new URL("../../design/i18n/it.json", import.meta.url), "utf8")) as Record<string, string>;
    expect(texts["privacy.delete.body"]).toContain("7 giorni");
    expect(texts["delete.body"]).toContain("7 giorni");
  });

  it("generates the token key in Secrets Manager and throttles the API", () => {
    t.hasResourceProperties("AWS::SecretsManager::Secret", { GenerateSecretString: Match.objectLike({ PasswordLength: 64 }) });
    t.hasResourceProperties("AWS::ApiGatewayV2::Stage", { DefaultRouteSettings: { ThrottlingRateLimit: 10, ThrottlingBurstLimit: 20 } });
  });

  it("exposes only public config to the Amplify build", () => {
    const branch = Object.values(t.findResources("AWS::Amplify::Branch"))[0]!;
    const names = (branch.Properties.EnvironmentVariables as { Name: string }[]).map(v => v.Name).sort();
    expect(names).toEqual(["VITE_API_URL", "VITE_COGNITO_CLIENT_ID", "VITE_COGNITO_DOMAIN", "VITE_CONTACT_EMAIL", "VITE_DAILY_LIMIT", "VITE_PRIVACY_MODEL"]);
    expect(branch.Properties.EnableAutoBuild).toBe(false);
  });

  it("lets the model-call cap be overridden and validates it", () => {
    const { t: t2 } = synth({ modelDailyLimit: 30 });
    t2.hasResourceProperties("AWS::Lambda::Function", { Environment: { Variables: Match.objectLike({ MODEL_DAILY_LIMIT: "30" }) } });
    expect(() => synth({ modelDailyLimit: 0 })).toThrow();
    synth({ dailyLimit: 20, modelDailyLimit: 400 }).t.hasResourceProperties("AWS::Lambda::Function", { Environment: { Variables: Match.objectLike({ DAILY_LIMIT: "20", MODEL_DAILY_LIMIT: "400" }) } });
    // the default is 100 regardless of dailyLimit
    synth({ dailyLimit: 3 }).t.hasResourceProperties("AWS::Lambda::Function", { Environment: { Variables: Match.objectLike({ MODEL_DAILY_LIMIT: "100" }) } });
  });

  it("adds the custom domain to sign-in, sign-out and CORS, keeps the Amplify address and redirects www", () => {
    const { t: t2 } = synth({ customDomain: "example.com" });
    const client = Object.values(t2.findResources("AWS::Cognito::UserPoolClient")).map(r => r.Properties).find(p => p.LogoutURLs)!;
    const api = Object.values(t2.findResources("AWS::ApiGatewayV2::Api"))[0]!.Properties;
    expect(client.CallbackURLs).toHaveLength(2);
    expect(client.CallbackURLs).toContain("https://example.com/");
    expect(client.LogoutURLs).toContain("https://example.com/");
    expect(api.CorsConfiguration.AllowOrigins).toHaveLength(2);
    expect(api.CorsConfiguration.AllowOrigins).toContain("https://example.com");
    const rules = Object.values(t2.findResources("AWS::Amplify::App"))[0]!.Properties.CustomRules;
    expect(rules[0]).toEqual({ Source: "https://www.example.com", Target: "https://example.com", Status: "301" });
    expect(rules).toHaveLength(2);
    expect(() => synth({ customDomain: "https://example.com" })).toThrow();
  });

  it("creates one dashboard and two email alarms, inside CloudWatch's free tier", () => {
    t.resourceCountIs("AWS::CloudWatch::Dashboard", 1);
    t.resourceCountIs("AWS::CloudWatch::Alarm", 2);
    t.hasResourceProperties("AWS::SNS::Subscription", { Protocol: "email", Endpoint: "privacy@example.com" });
    t.hasResourceProperties("AWS::Lambda::Function", { LoggingConfig: Match.objectLike({ LogFormat: "JSON" }) });
    const [topic] = Object.keys(t.findResources("AWS::SNS::Topic"));
    t.hasResourceProperties("AWS::SNS::Subscription", { TopicArn: { Ref: topic } });
    for (const { Properties: p } of Object.values(t.findResources("AWS::CloudWatch::Alarm"))) {
      // CDK writes a labelled metric under Metrics, a plain one on the alarm itself.
      expect(p.Metrics ? { Statistic: p.Metrics[0].MetricStat.Stat, Period: p.Metrics[0].MetricStat.Period } : p).toMatchObject({ Statistic: "Sum", Period: 900 });
      expect(p).toMatchObject({ Threshold: 3, AlarmActions: [{ Ref: topic }], OKActions: [{ Ref: topic }] });
    }
    const filters = Object.values(t.findResources("AWS::Logs::MetricFilter"));
    expect(filters.length).toBeGreaterThan(0);
    expect(filters.length).toBeLessThanOrEqual(10);
  });

  it("keeps the alarm email out of resource names, which the public deploy log prints", () => {
    expect(Object.keys(t.toJSON().Resources).join()).not.toMatch(/privacy|example/i);
  });

  it("keeps what OpenTofu takes over when the stack is deleted, and nothing else", () => {
    const resources = Object.values(t.toJSON().Resources as Record<string, { Type: string; DeletionPolicy?: string }>);
    for (const type of KEPT_TYPES) expect(resources.some(r => r.Type === type), type).toBe(true);
    for (const r of resources) expect(r.DeletionPolicy === "Retain", r.Type).toBe(KEPT_TYPES.includes(r.Type));
  });

  it("rejects a daily limit outside 3–20", () => {
    expect(() => synth({ dailyLimit: 21 })).toThrow();
    expect(() => synth({ dailyLimit: 2 })).toThrow();
  });
});

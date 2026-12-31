import path from "node:path";
import { fileURLToPath } from "node:url";
import { CfnOutput, CfnResource, Duration, RemovalPolicy, SecretValue, Stack, type StackProps } from "aws-cdk-lib";
import { CfnStage, CorsHttpMethod, HttpApi, HttpMethod } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpUserPoolAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import { CfnApp, CfnBranch } from "aws-cdk-lib/aws-amplify";
import * as cognito from "aws-cdk-lib/aws-cognito";
import { AttributeType, BillingMode, Table, TableEncryption } from "aws-cdk-lib/aws-dynamodb";
import { Effect, PolicyStatement } from "aws-cdk-lib/aws-iam";
import { Architecture, LoggingFormat, Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction, OutputFormat } from "aws-cdk-lib/aws-lambda-nodejs";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import { Secret } from "aws-cdk-lib/aws-secretsmanager";
import type { Construct } from "constructs";
import { Monitoring } from "./monitoring.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(here, "..", "..");

/** Where Cognito sends the iPhone app back after sign-in. Same value in ios/Cogilla/Auth.swift. */
export const IOS_CALLBACK_URL = "cogilla://signin";

/**
 * OpenTofu takes these over from this stack. Kept, so that deleting the stack afterwards leaves them running.
 * Everything else (Lambda, role, logs, alarms, token key) is created again by OpenTofu and goes away with the stack.
 */
export const KEPT_TYPES = [
  "AWS::Cognito::UserPool", "AWS::Cognito::UserPoolDomain", "AWS::Cognito::UserPoolIdentityProvider", "AWS::Cognito::UserPoolClient",
  "AWS::DynamoDB::Table",
  "AWS::ApiGatewayV2::Api", "AWS::ApiGatewayV2::Stage", "AWS::ApiGatewayV2::Authorizer", "AWS::ApiGatewayV2::Integration", "AWS::ApiGatewayV2::Route",
  "AWS::Amplify::App", "AWS::Amplify::Branch",
  "AWS::CloudWatch::Dashboard"
];

export interface DaConfig {
  /** Google OAuth client id (public). Its secret lives in Secrets Manager under googleOAuthSecretName, field "clientSecret". */
  googleClientId: string;
  googleOAuthSecretName: string;
  /** Pre-created Secrets Manager secret holding the OpenRouter API key (plain string). */
  openrouterSecretName: string;
  openrouterModel: string;
  cognitoDomainPrefix: string;
  contactEmail: string;
  dailyLimit: number;
  /** Max model calls per Google identity per Rome day (1–1000); defaults to 100 (see README). */
  modelDailyLimit?: number;
  /** Root domain of the site, e.g. example.com. www.<domain> redirects to it. The Amplify domain association itself is made by hand (see README). */
  customDomain?: string;
  /** Extra allowed origins, e.g. http://localhost:5173 for a non-prod preview. */
  extraOrigins: string[];
}

export class DaStack extends Stack {
  constructor(scope: Construct, id: string, props: StackProps & { config: DaConfig }) {
    super(scope, id, props);
    const c = props.config;
    if (!Number.isInteger(c.dailyLimit) || c.dailyLimit < 3 || c.dailyLimit > 20) throw new Error("dailyLimit must be 3–20");
    const modelDailyLimit = c.modelDailyLimit ?? 100;
    if (!Number.isInteger(modelDailyLimit) || modelDailyLimit < 1 || modelDailyLimit > 1000) throw new Error("modelDailyLimit must be 1–1000");

    if (c.customDomain !== undefined && !/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(c.customDomain)) throw new Error("customDomain must be a bare domain, e.g. example.com");

    /* ---------- frontend hosting (Amplify, manual deploys; no repo connection, no auto-publish) ---------- */
    const amplifyApp = new CfnApp(this, "Web", {
      name: "cogilla",
      platform: "WEB",
      customRules: [
        // Must come before the catch-all: Amplify applies the first rule that matches.
        ...(c.customDomain ? [{ source: `https://www.${c.customDomain}`, target: `https://${c.customDomain}`, status: "301" }] : []),
        { source: "/<*>", target: "/index.html", status: "404-200" }
      ],
      customHeaders: [
        "customHeaders:",
        "  - pattern: '**'",
        "    headers:",
        "      - key: Strict-Transport-Security",
        "        value: max-age=31536000; includeSubDomains",
        "      - key: X-Content-Type-Options",
        "        value: nosniff",
        "      - key: Referrer-Policy",
        "        value: no-referrer",
        "      - key: X-Frame-Options",
        "        value: DENY"
      ].join("\n")
    });
    const branchName = "main";
    const appUrl = `https://${branchName}.${amplifyApp.attrDefaultDomain}`;
    const siteUrl = c.customDomain ? `https://${c.customDomain}` : appUrl;
    // The Amplify address keeps working next to the custom domain.
    const origins = [...new Set([siteUrl, appUrl, ...c.extraOrigins])];

    /* ---------- auth: Cognito with Google as the only identity provider ---------- */
    const pool = new cognito.UserPool(this, "Users", {
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      standardAttributes: { email: { required: false, mutable: true }, givenName: { required: false, mutable: true }, fullname: { required: false, mutable: true } },
      accountRecovery: cognito.AccountRecovery.NONE,
      deletionProtection: true,
      removalPolicy: RemovalPolicy.RETAIN
    });
    const google = new cognito.UserPoolIdentityProviderGoogle(this, "Google", {
      userPool: pool,
      clientId: c.googleClientId,
      clientSecretValue: SecretValue.secretsManager(c.googleOAuthSecretName, { jsonField: "clientSecret" }),
      scopes: ["openid", "email", "profile"],
      attributeMapping: {
        email: cognito.ProviderAttribute.GOOGLE_EMAIL,
        givenName: cognito.ProviderAttribute.GOOGLE_GIVEN_NAME,
        fullname: cognito.ProviderAttribute.GOOGLE_NAME
      }
    });
    const domain = pool.addDomain("Domain", { cognitoDomain: { domainPrefix: c.cognitoDomainPrefix } });
    const client = pool.addClient("Web", {
      generateSecret: false,
      supportedIdentityProviders: [cognito.UserPoolClientIdentityProvider.GOOGLE],
      authFlows: {},
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE],
        callbackUrls: origins.map(o => `${o}/`),
        logoutUrls: origins.map(o => `${o}/`)
      },
      preventUserExistenceErrors: true,
      idTokenValidity: Duration.hours(1),
      accessTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(1),
      enableTokenRevocation: true
    });
    client.node.addDependency(google);
    // The iPhone app: a public client like the site's, but it keeps its refresh token in the Keychain, so it stays signed in.
    const iosClient = pool.addClient("Ios", {
      generateSecret: false,
      supportedIdentityProviders: [cognito.UserPoolClientIdentityProvider.GOOGLE],
      authFlows: {},
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE],
        callbackUrls: [IOS_CALLBACK_URL]
      },
      preventUserExistenceErrors: true,
      idTokenValidity: Duration.hours(1),
      accessTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(90),
      enableTokenRevocation: true
    });
    iosClient.node.addDependency(google);

    /* ---------- data: one table: consent profile, per-Google-identity day counters (domande, model calls), used token ids; TTL expires counters and token ids ---------- */
    const table = new Table(this, "UserData", {
      partitionKey: { name: "pk", type: AttributeType.STRING },
      sortKey: { name: "sk", type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      encryption: TableEncryption.AWS_MANAGED,
      timeToLiveAttribute: "ttl",
      // Restorable to any second of the last 7 days. The privacy page and the delete dialog state these days: change them together.
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true, recoveryPeriodInDays: 7 },
      removalPolicy: RemovalPolicy.RETAIN
    });

    /* ---------- secrets: values never in code or template ---------- */
    const tokenSecret = new Secret(this, "TokenKey", {
      description: "Key material for the encrypted exercise token (generated by AWS).",
      generateSecretString: { passwordLength: 64, excludePunctuation: true }
    });
    const openrouterSecret = Secret.fromSecretNameV2(this, "OpenRouterKey", c.openrouterSecretName);

    /* ---------- API: one Lambda behind an HTTP API with the Cognito JWT authorizer on every route ---------- */
    const logs = new LogGroup(this, "ApiLogs", { retention: RetentionDays.TWO_WEEKS, removalPolicy: RemovalPolicy.DESTROY });
    const fn = new NodejsFunction(this, "Api", {
      entry: path.join(repoRoot, "backend", "src", "handler.ts"),
      projectRoot: repoRoot,
      depsLockFilePath: path.join(repoRoot, "package-lock.json"),
      handler: "handler",
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(29),
      logGroup: logs,
      // The metric filters in monitoring.ts read these lines as JSON.
      loggingFormat: LoggingFormat.JSON,
      environment: {
        TABLE_NAME: table.tableName,
        DAILY_LIMIT: String(c.dailyLimit),
        MODEL_DAILY_LIMIT: String(modelDailyLimit),
        OPENROUTER_MODEL: c.openrouterModel,
        OPENROUTER_SECRET_ARN: openrouterSecret.secretArn,
        TOKEN_SECRET_ARN: tokenSecret.secretArn,
        USER_POOL_ID: pool.userPoolId,
        USER_POOL_CLIENT_IDS: `${client.userPoolClientId},${iosClient.userPoolClientId}`,
        NODE_OPTIONS: "--enable-source-maps"
      },
      bundling: { format: OutputFormat.ESM, minify: true, sourceMap: true, target: "node22", externalModules: ["@aws-sdk/*"],
        banner: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" }
    });
    // Least privilege: only the item operations the code uses, on this table only.
    fn.addToRolePolicy(new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:Query", "dynamodb:BatchWriteItem"],
      resources: [table.tableArn]
    }));
    tokenSecret.grantRead(fn);
    openrouterSecret.grantRead(fn);
    fn.addToRolePolicy(new PolicyStatement({ effect: Effect.ALLOW, actions: ["cognito-idp:AdminGetUser", "cognito-idp:AdminUserGlobalSignOut", "cognito-idp:AdminDeleteUser"], resources: [pool.userPoolArn] }));

    const api = new HttpApi(this, "Http", {
      corsPreflight: {
        allowOrigins: origins,
        allowMethods: [CorsHttpMethod.GET, CorsHttpMethod.POST, CorsHttpMethod.DELETE],
        allowHeaders: ["authorization", "content-type"],
        maxAge: Duration.hours(1)
      },
      createDefaultStage: true
    });
    const authorizer = new HttpUserPoolAuthorizer("Cognito", pool, { userPoolClients: [client, iosClient] });
    const integration = new HttpLambdaIntegration("ApiIntegration", fn);
    const routes: [HttpMethod, string][] = [
      [HttpMethod.GET, "/me"], [HttpMethod.POST, "/consent"], [HttpMethod.POST, "/exercise"], [HttpMethod.POST, "/contest"],
      [HttpMethod.POST, "/insist"], [HttpMethod.POST, "/review"], [HttpMethod.GET, "/progress"], [HttpMethod.DELETE, "/account"]
    ];
    for (const [method, p] of routes) api.addRoutes({ path: p, methods: [method], integration, authorizer });
    // Throttle the whole API: the per-user daily cap protects generation; this protects the free defence/review calls.
    const stage = api.defaultStage?.node.defaultChild as CfnStage;
    stage.defaultRouteSettings = { throttlingRateLimit: 10, throttlingBurstLimit: 20 };

    new Monitoring(this, "Monitoring", { api, fn, logs, alarmEmail: c.contactEmail });

    /* ---------- Amplify branch with public build-time config only (no secrets) ---------- */
    new CfnBranch(this, "WebMain", {
      appId: amplifyApp.attrAppId,
      branchName,
      stage: "DEVELOPMENT",
      enableAutoBuild: false,
      environmentVariables: [
        { name: "VITE_API_URL", value: api.apiEndpoint },
        { name: "VITE_COGNITO_DOMAIN", value: domain.baseUrl() },
        { name: "VITE_COGNITO_CLIENT_ID", value: client.userPoolClientId },
        { name: "VITE_PRIVACY_MODEL", value: c.openrouterModel },
        { name: "VITE_CONTACT_EMAIL", value: c.contactEmail },
        { name: "VITE_DAILY_LIMIT", value: String(c.dailyLimit) }
      ]
    });

    for (const r of this.node.findAll()) {
      if (r instanceof CfnResource && KEPT_TYPES.includes(r.cfnResourceType)) r.applyRemovalPolicy(RemovalPolicy.RETAIN);
    }

    new CfnOutput(this, "AppUrl", { value: siteUrl });
    new CfnOutput(this, "ApiUrl", { value: api.apiEndpoint });
    new CfnOutput(this, "CognitoDomain", { value: domain.baseUrl() });
    new CfnOutput(this, "UserPoolClientId", { value: client.userPoolClientId });
    new CfnOutput(this, "IosClientId", { value: iosClient.userPoolClientId });
    new CfnOutput(this, "AmplifyAppId", { value: amplifyApp.attrAppId });
  }
}

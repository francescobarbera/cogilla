import { App } from "aws-cdk-lib";
import { DeployAccessStack } from "../lib/deploy-access.js";
import { DaStack, type DaConfig } from "../lib/stack.js";

const app = new App();
const ctx = (k: string) => {
  const v = app.node.tryGetContext(k);
  return v === undefined || v === null ? undefined : String(v);
};
const need = (k: string) => {
  const v = ctx(k);
  if (!v) throw new Error(`Missing CDK context "${k}" (pass -c ${k}=... ; see README). No secret values go here.`);
  return v;
};

const config: DaConfig = {
  googleClientId: need("googleClientId"),
  googleOAuthSecretName: need("googleOAuthSecretName"),
  openrouterSecretName: need("openrouterSecretName"),
  openrouterModel: need("openrouterModel"),
  cognitoDomainPrefix: need("cognitoDomainPrefix"),
  contactEmail: need("contactEmail"),
  dailyLimit: Number(ctx("dailyLimit") ?? "5"),
  modelDailyLimit: ctx("modelDailyLimit") ? Number(ctx("modelDailyLimit")) : undefined,
  customDomain: ctx("customDomain") || undefined,
  extraOrigins: (ctx("extraOrigins") ?? "").split(",").map(s => s.trim()).filter(Boolean)
};

// Region is eu-west-1 per the issue. Pass -c account=<id> when deploying: CDK then refuses credentials for any other account.
// Without it the account comes from the deploying profile (none needed for synth).
const env = { region: ctx("region") ?? "eu-west-1", account: ctx("account") ?? process.env.CDK_DEFAULT_ACCOUNT };
new DaStack(app, "Cogilla", { env, config });

// What lets GitHub Actions deploy the stack above. Deployed once, by hand.
const { googleClientId, openrouterModel, cognitoDomainPrefix, contactEmail } = config;
new DeployAccessStack(app, "CogillaDeployAccess", { env, settings: { googleClientId, openrouterModel, cognitoDomainPrefix, contactEmail } });

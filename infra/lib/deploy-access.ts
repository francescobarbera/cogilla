import { CfnOutput, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import { CfnOIDCProvider, Effect, PolicyStatement, Role, WebIdentityPrincipal } from "aws-cdk-lib/aws-iam";
import { StringParameter } from "aws-cdk-lib/aws-ssm";
import type { Construct } from "constructs";

/** Settings the deploy workflow reads at run time. Not secret, but kept out of the public repository and its logs. */
export interface DeploySettings {
  googleClientId: string;
  openrouterModel: string;
  cognitoDomainPrefix: string;
  contactEmail: string;
}
export const DEPLOY_SETTINGS_PARAMETER = "/cogilla/deploy-settings";

/**
 * The only token GitHub issues to a job running on this repository's main branch. The numeric ids are GitHub's
 * immutable subject format: a repository re-created with the same name would not match. Pull requests get another subject.
 */
export const GITHUB_SUBJECT = "repo:francescobarbera@2471086/cogilla@1454540584:ref:refs/heads/main";
const GITHUB = "token.actions.githubusercontent.com";

/**
 * Lets the deploy workflow in without a stored key. Deployed by hand, never by the workflow itself (see README).
 * The role can only hand over to the CDK bootstrap roles, publish the Amplify main branch and read its settings.
 * CloudFormation then acts with the bootstrap execution role, which is an administrator of this account.
 */
export class DeployAccessStack extends Stack {
  constructor(scope: Construct, id: string, props: StackProps & { settings: DeploySettings }) {
    super(scope, id, props);
    const provider = new CfnOIDCProvider(this, "GitHub", { url: `https://${GITHUB}`, clientIdList: ["sts.amazonaws.com"] });
    provider.applyRemovalPolicy(RemovalPolicy.RETAIN); // OpenTofu takes it over: an account can have only one
    const role = new Role(this, "Role", {
      description: "GitHub Actions deploys of the main branch.",
      assumedBy: new WebIdentityPrincipal(provider.attrArn, {
        StringEquals: { [`${GITHUB}:aud`]: "sts.amazonaws.com", [`${GITHUB}:sub`]: GITHUB_SUBJECT }
      })
    });
    const settings = new StringParameter(this, "Settings", {
      parameterName: DEPLOY_SETTINGS_PARAMETER,
      stringValue: this.toJsonString(props.settings)
    });
    settings.grantRead(role);
    const bootstrap = (name: string) => `arn:${this.partition}:iam::${this.account}:role/cdk-hnb659fds-${name}-role-${this.account}-${this.region}`;
    role.addToPolicy(new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ["sts:AssumeRole"],
      resources: ["deploy", "file-publishing", "lookup"].map(bootstrap)
    }));
    role.addToPolicy(new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ["cloudformation:DescribeStacks"],
      resources: [this.formatArn({ service: "cloudformation", resource: "stack", resourceName: "Cogilla/*" })]
    }));
    const branch = this.formatArn({ service: "amplify", resource: "apps", resourceName: "*/branches/main" });
    role.addToPolicy(new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ["amplify:GetBranch", "amplify:CreateDeployment", "amplify:StartDeployment", "amplify:GetJob"],
      resources: [branch, `${branch}/*`]
    }));
    new CfnOutput(this, "RoleArn", { value: role.roleArn });
  }
}

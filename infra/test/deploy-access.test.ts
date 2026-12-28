import { App } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { DeployAccessStack, GITHUB_SUBJECT } from "../lib/deploy-access.js";

const settings = { googleClientId: "id", openrouterModel: "vendor/model", cognitoDomainPrefix: "p", contactEmail: "privacy@example.com" };
const t = Template.fromStack(new DeployAccessStack(new App(), "T", { env: { region: "eu-west-1" }, settings }));

describe("DeployAccessStack", () => {
  it("trusts only this repository's main branch, by exact match", () => {
    const [role] = Object.values(t.findResources("AWS::IAM::Role"));
    const statements = role!.Properties.AssumeRolePolicyDocument.Statement;
    expect(statements).toHaveLength(1);
    expect(statements[0].Action).toBe("sts:AssumeRoleWithWebIdentity");
    expect(statements[0].Condition).toEqual({ StringEquals: {
      "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
      "token.actions.githubusercontent.com:sub": GITHUB_SUBJECT
    } });
    expect(GITHUB_SUBJECT).toMatch(/^repo:francescobarbera@\d+\/cogilla@\d+:ref:refs\/heads\/main$/);
  });

  it("grants no wildcard action and cannot assume the CloudFormation execution role directly", () => {
    const policies = Object.values(t.findResources("AWS::IAM::Policy"));
    const statements = policies.flatMap(p => p.Properties.PolicyDocument.Statement as { Action: string | string[]; Resource: unknown }[]);
    for (const a of statements.flatMap(s => s.Action)) expect(a).not.toContain("*");
    for (const s of statements) expect(s.Resource).not.toBe("*");
    expect(JSON.stringify(statements)).not.toContain("cfn-exec");
  });
});

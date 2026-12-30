import { Duration } from "aws-cdk-lib";
import type { HttpApi } from "aws-cdk-lib/aws-apigatewayv2";
import { Alarm, ComparisonOperator, Dashboard, GraphWidget, type IMetric, LogQueryVisualizationType, LogQueryWidget, Metric, PeriodOverride, TextWidget, TreatMissingData } from "aws-cdk-lib/aws-cloudwatch";
import { SnsAction } from "aws-cdk-lib/aws-cloudwatch-actions";
import type { IFunction } from "aws-cdk-lib/aws-lambda";
import { FilterPattern, type LogGroup, MetricFilter } from "aws-cdk-lib/aws-logs";
import { Subscription, SubscriptionProtocol, Topic } from "aws-cdk-lib/aws-sns";
import { Construct } from "constructs";

const NAMESPACE = "Cogilla";

/**
 * One dashboard and two email alarms. The Cogilla metrics are read from the numbers and codes the backend logs
 * (backend/src/log.ts). Kept inside CloudWatch's free tier: 10 custom metrics, 3 dashboards, 10 alarms.
 */
export class Monitoring extends Construct {
  constructor(scope: Construct, id: string, p: { api: HttpApi; fn: IFunction; logs: LogGroup; alarmEmail: string }) {
    super(scope, id);

    const fromLogs = (name: string, pattern: string, value = "1") => {
      new MetricFilter(this, name, { logGroup: p.logs, metricNamespace: NAMESPACE, metricName: name, metricValue: value, filterPattern: FilterPattern.literal(pattern) });
      return (statistic: string, label: string, period = Duration.hours(1)) => new Metric({ namespace: NAMESPACE, metricName: name, statistic, label, period });
    };
    const roundsStarted = fromLogs("RoundsStarted", '{ $.message.event = "round_started" }');
    const roundsFinished = fromLogs("RoundsFinished", '{ $.message.event = "round_finished" }');
    const aiDuration = fromLogs("AiDuration", '{ $.message.event = "ai_call" }', "$.message.ms");
    const tokensIn = fromLogs("AiTokensIn", '{ $.message.event = "ai_call" && $.message.tokensIn >= 0 }', "$.message.tokensIn");
    const tokensOut = fromLogs("AiTokensOut", '{ $.message.event = "ai_call" && $.message.tokensOut >= 0 }', "$.message.tokensOut");
    // A player reaching the daily cap (model_limit) is not a failure of the AI.
    const aiFailures = fromLogs("AiFailures", '{ ($.message.event = "llm_failed" || $.message.event = "llm_invalid_output") && $.message.code != "model_limit" }');

    /* ---------- alarms ---------- */
    const topic = new Topic(this, "Alarms");
    // Not EmailSubscription: it would put the address in the resource name, which the public deploy log prints.
    new Subscription(this, "AlarmEmail", { topic, protocol: SubscriptionProtocol.EMAIL, endpoint: p.alarmEmail });
    const window = Duration.minutes(15);
    const alarm = (name: string, alarmDescription: string, metric: IMetric) => {
      const a = new Alarm(this, name, {
        alarmDescription, metric, threshold: 3, evaluationPeriods: 1,
        comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: TreatMissingData.NOT_BREACHING
      });
      a.addAlarmAction(new SnsAction(topic));
      a.addOkAction(new SnsAction(topic));
    };
    alarm("ServerErrors", "Cogilla: 3 or more requests failed on the server in 15 minutes.", p.api.metricServerError({ period: window, statistic: "Sum" }));
    alarm("AiNotAnswering", "Cogilla: the AI failed 3 or more steps (question, defence or tip) in 15 minutes. Check OpenRouter's status, credit and key.", aiFailures("Sum", "Failures", window));

    /* ---------- dashboard ---------- */
    const hour = Duration.hours(1), day = Duration.days(1);
    const graph = (title: string, left: IMetric[], unit?: string) => new GraphWidget({ title, left, width: 8, height: 6, leftYAxis: { min: 0, label: unit, showUnits: false } });
    const heading = (markdown: string) => new TextWidget({ markdown, width: 24, height: 1 });
    const dashboard = new Dashboard(this, "Dashboard", { dashboardName: "Cogilla", defaultInterval: Duration.days(7), periodOverride: PeriodOverride.INHERIT });
    dashboard.addWidgets(heading("## Players"));
    dashboard.addWidgets(
      graph("Rounds per day", [roundsStarted("Sum", "Started", day), roundsFinished("Sum", "Finished", day)]),
      graph("Rounds per hour", [roundsStarted("Sum", "Started"), roundsFinished("Sum", "Finished")]),
      graph("Requests per hour", [p.api.metricCount({ period: hour, statistic: "Sum", label: "Requests" })])
    );
    dashboard.addWidgets(heading("## AI"));
    dashboard.addWidgets(
      graph("AI calls and failed steps per hour", [aiDuration("SampleCount", "Calls"), aiFailures("Sum", "Failed steps (question, defence, tip)")]),
      graph("AI answer time", [aiDuration("p50", "Typical"), aiDuration("p95", "Slowest 5%")], "ms"),
      graph("AI tokens per day", [tokensIn("Sum", "Sent", day), tokensOut("Sum", "Received", day)])
    );
    dashboard.addWidgets(heading("## Health"));
    dashboard.addWidgets(
      graph("Failed requests per hour", [p.api.metricServerError({ period: hour, statistic: "Sum", label: "Server errors (5xx)" }), p.api.metricClientError({ period: hour, statistic: "Sum", label: "Refused requests (4xx)" })]),
      graph("Response time", [p.api.metricLatency({ period: hour, statistic: "p50", label: "Typical" }), p.api.metricLatency({ period: hour, statistic: "p95", label: "Slowest 5%" })], "ms"),
      graph("Lambda crashes and throttles per hour", [p.fn.metricErrors({ period: hour, label: "Crashes" }), p.fn.metricThrottles({ period: hour, label: "Throttles" })])
    );
    dashboard.addWidgets(new LogQueryWidget({
      title: "Latest errors", width: 24, height: 6, view: LogQueryVisualizationType.TABLE, logGroupNames: [p.logs.logGroupName],
      queryLines: ["fields @timestamp, message.event, message.code", 'filter level = "ERROR"', "sort @timestamp desc", "limit 20"]
    }));
  }
}

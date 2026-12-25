/// <reference path="./.sst/platform/config.d.ts" />

// Deploys Klarity to AWS: Next.js on Lambda + CloudFront (OpenNext) and a DynamoDB table.
// Secrets: npx sst secret set LlmApiKey <key> (same for OpenAlexApiKey, InngestEventKey, InngestSigningKey)
export default $config({
  app(input) {
    return {
      name: "klarity",
      removal: input?.stage === "prod" ? "retain" : "remove",
      home: "aws",
      // Local deploys use the dedicated "klarity" AWS profile by default.
      // Override with SST_AWS_PROFILE=default (or any profile) if you prefer.
      providers: {
        aws: {
          region: process.env.AWS_REGION ?? "us-east-1",
          profile: process.env.SST_AWS_PROFILE ?? (process.env.CI ? undefined : "klarity"),
        },
      },
    };
  },
  async run() {
    const table = new sst.aws.Dynamo("KlarityTable", {
      fields: { pk: "string", sk: "string" },
      primaryIndex: { hashKey: "pk", rangeKey: "sk" },
    });

    const llmApiKey = new sst.Secret("LlmApiKey", "");
    const openAlexKey = new sst.Secret("OpenAlexApiKey", "");
    const inngestEventKey = new sst.Secret("InngestEventKey");
    const inngestSigningKey = new sst.Secret("InngestSigningKey");

    const web = new sst.aws.Nextjs("Klarity", {
      link: [table],
      // LLM steps can take longer than the default 20s; CloudFront caps origin reads at 60s.
      server: { timeout: "60 seconds" },
      environment: {
        KLARITY_TABLE: table.name,
        // Production always runs durably on Inngest and always uses live literature.
        KLARITY_RUNTIME: "inngest",
        KLARITY_FIXTURES: "0",
        LLM_BASE_URL: process.env.LLM_BASE_URL ?? "https://api.fireworks.ai/inference/v1",
        LLM_MODEL: process.env.LLM_MODEL ?? "accounts/fireworks/models/deepseek-v4p1-flash-1214",
        LLM_API_KEY: llmApiKey.value,
        OPENALEX_API_KEY: openAlexKey.value,
        INNGEST_EVENT_KEY: inngestEventKey.value,
        INNGEST_SIGNING_KEY: inngestSigningKey.value,
        MONITOR_INTERVAL: process.env.MONITOR_INTERVAL ?? "1d",
        MAX_PROJECTS_PER_DAY: process.env.MAX_PROJECTS_PER_DAY ?? "25",
        MAX_ACTIVE_PROJECTS: process.env.MAX_ACTIVE_PROJECTS ?? "5",
        NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY ?? "",
        NEXT_PUBLIC_POSTHOG_HOST:
          process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com",
      },
    });

    return { url: web.url, table: table.name };
  },
});

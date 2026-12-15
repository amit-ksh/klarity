/// <reference path="./.sst/platform/config.d.ts" />

// Deploys Klarity to AWS: Next.js on Lambda + CloudFront (OpenNext) and a DynamoDB table.
// Secrets: npx sst secret set LlmApiKey <key> (same for OpenAlexApiKey, InngestEventKey, InngestSigningKey)
export default $config({
  app(input) {
    return {
      name: "klarity",
      removal: input?.stage === "prod" ? "retain" : "remove",
      home: "aws",
      // Local deploys use the dedicated "klarity" AWS profile; CI supplies credentials via env.
      providers: { aws: { region: "us-east-1", profile: process.env.CI ? undefined : "klarity" } },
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
      environment: {
        KLARITY_TABLE: table.name,
        LLM_BASE_URL: process.env.LLM_BASE_URL ?? "https://api.fireworks.ai/inference/v1",
        LLM_MODEL: process.env.LLM_MODEL ?? "accounts/fireworks/models/gpt-oss-120b",
        LLM_API_KEY: llmApiKey.value,
        OPENALEX_API_KEY: openAlexKey.value,
        INNGEST_EVENT_KEY: inngestEventKey.value,
        INNGEST_SIGNING_KEY: inngestSigningKey.value,
        MONITOR_INTERVAL: process.env.MONITOR_INTERVAL ?? "1d",
      },
    });

    return { url: web.url, table: table.name };
  },
});

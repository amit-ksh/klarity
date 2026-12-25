/*
 * DynamoDB storage smoke test — run after a deploy (or against a local table).
 *
 *   KLARITY_TABLE=KlarityTable AWS_REGION=us-east-1 npm run test:dynamo
 *
 * It exercises the same item shape and the same nested ADD expression the
 * DynamoBackend uses for the progress ledger.
 */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";

const table = process.env.KLARITY_TABLE;
if (!table) {
  console.error("KLARITY_TABLE is required (the deployed table name, or a local one).");
  process.exit(1);
}

const doc = DynamoDBDocumentClient.from(
  new DynamoDBClient({ region: process.env.AWS_REGION ?? "us-east-1" }),
  { marshallOptions: { removeUndefinedValues: true } },
);

const pk = `SMOKE#${Date.now()}`;
const sk = "PROGRESS";
let passed = 0;
let failed = 0;

const check = (name, cond, detail = "") => {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
};

async function main() {
  console.log(`\nDynamoDB smoke test · table ${table}\n`);
  try {
    await doc.send(
      new PutCommand({
        TableName: table,
        Item: { pk, sk, value: { analyzed: 0, total: 3, batches: 0 } },
      }),
    );
    const got = await doc.send(new GetCommand({ TableName: table, Key: { pk, sk } }));
    check("put + get round-trips the record", got.Item?.value?.total === 3, JSON.stringify(got.Item?.value));

    const updated = await doc.send(
      new UpdateCommand({
        TableName: table,
        Key: { pk, sk },
        UpdateExpression: "ADD #v.#a :one, #v.#b :one",
        ExpressionAttributeNames: { "#v": "value", "#a": "analyzed", "#b": "batches" },
        ExpressionAttributeValues: { ":one": 1 },
        ReturnValues: "ALL_NEW",
      }),
    );
    check(
      "nested ADD increments analyzed and batches",
      updated.Attributes?.value?.analyzed === 1 && updated.Attributes?.value?.batches === 1,
      JSON.stringify(updated.Attributes?.value),
    );

    const queried = await doc.send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: "pk = :pk",
        ExpressionAttributeValues: { ":pk": pk },
      }),
    );
    check("query returns the partition", (queried.Items?.length ?? 0) === 1, String(queried.Items?.length));

    // The usage limits: a counter that refuses to go above its limit.
    const bump = () =>
      doc
        .send(
          new UpdateCommand({
            TableName: table,
            Key: { pk, sk },
            UpdateExpression: "SET expiresAt = :e ADD #n :by",
            ConditionExpression: "attribute_not_exists(#n) OR #n <= :room",
            ExpressionAttributeNames: { "#n": "n" },
            ExpressionAttributeValues: { ":by": 1, ":room": 1, ":e": Math.floor(Date.now() / 1000) + 3600 },
          }),
        )
        .then(() => true)
        .catch((e) => {
          if (e.name === "ConditionalCheckFailedException") return false;
          throw e;
        });
    const granted = (await Promise.all([bump(), bump(), bump(), bump(), bump()])).filter(Boolean).length;
    check("a limited counter stops at its limit", granted === 2, String(granted));

    await doc.send(new DeleteCommand({ TableName: table, Key: { pk, sk } }));
    const gone = await doc.send(new GetCommand({ TableName: table, Key: { pk, sk } }));
    check("delete removes the record", gone.Item === undefined);
  } finally {
    await doc
      .send(new DeleteCommand({ TableName: table, Key: { pk, sk } }))
      .catch(() => undefined);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error("\nDynamoDB smoke test crashed:", e);
  process.exit(1);
});

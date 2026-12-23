import assert from "node:assert/strict";
import { test } from "node:test";
import { app } from "./setup.mjs";

const { tidyPrice } = await app("lib/pricing");

test("only empty decimals are dropped from a price", () => {
  const cases = { "$15.00": "$15", "₹1,392.52": "₹1,392.52", "₹1,400.00": "₹1,400", "¥2,427": "¥2,427", "14,00 €": "14 €", "$1,000": "$1,000", "R$ 1.500,00": "R$ 1.500", "€100.05": "€100.05" };
  for (const [from, to] of Object.entries(cases)) assert.equal(tidyPrice(from), to);
});

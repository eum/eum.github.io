const assert = require("node:assert/strict");
const { parseAmount, toYen } = require("./parse-amount.js");

function yen(text, perYen) {
  const parsed = parseAmount(text);
  assert.ok(parsed, text);
  return Math.round(toYen(parsed.amount, parsed.code, perYen));
}

const rates = { usd: 0.01, krw: 10, eur: 0.008, cny: 0.05, jpy: 1 };

assert.deepEqual(parseAmount("330,000원"), {
  amount: 330000,
  code: "krw",
  label: "원",
  ambiguousDollar: false,
});
assert.equal(yen("330,000원", rates), 33000);

assert.equal(parseAmount("38000엔").code, "jpy");
assert.equal(parseAmount("38000엔").amount, 38000);
assert.equal(parseAmount("３３０，０００円").amount, 330000);
assert.equal(parseAmount("330,000円").code, "jpy");

assert.equal(parseAmount("$12.50").amount, 12.5);
assert.equal(parseAmount("$12.50").code, "usd");
assert.equal(parseAmount("$12.50").ambiguousDollar, true);
assert.equal(yen("$12.50", rates), 1250);

assert.equal(parseAmount("12.50달러").ambiguousDollar, false);
assert.equal(parseAmount("100불").amount, 100);
assert.equal(parseAmount("US$1,234").code, "usd");
assert.equal(parseAmount("US$1,234").amount, 1234);
assert.equal(parseAmount("HK$500").code, "hkd");

assert.equal(parseAmount("€1,234.56").amount, 1234.56);
assert.equal(parseAmount("1.234,56 €").amount, 1234.56);
assert.equal(parseAmount("1.234,56 €").code, "eur");

assert.equal(parseAmount("5만원").amount, 50000);
assert.equal(parseAmount("3.3만 엔").amount, 33000);
assert.equal(parseAmount("1억 2,000만 원").amount, 120000000);

assert.equal(parseAmount("호주 달러 20").code, "aud");
assert.equal(parseAmount("USD 100").code, "usd");
assert.equal(parseAmount("100 CNY").code, "cny");
assert.equal(yen("100 CNY", rates), 2000);

assert.equal(parseAmount("5만 10원"), null);
assert.equal(parseAmount("원래 가격"), null);
assert.equal(parseAmount("10달러에서 20달러"), null);
assert.equal(parseAmount("그냥 문장"), null);
assert.equal(parseAmount("100"), null);
assert.equal(parseAmount(""), null);

assert.equal(toYen(100, "usd", rates), 10000);
assert.equal(toYen(500, "jpy", rates), 500);
assert.equal(toYen(10, "zzz", rates), null);

console.log("parse-amount checks passed");

const assert = require("node:assert/strict");
const { simulateShop } = require("./installment.js");

const three = simulateShop(38000, 3);
assert.equal(three.feeTotal, 775);
assert.equal(three.payAmountTotal, 38775);
assert.equal(three.payFirstTime, 12925);
assert.equal(three.payAfterSecondTime, 12925);

const five = simulateShop(38000, 5);
assert.equal(five.feeTotal, 1292);
assert.equal(five.payFirstTime, 7860);
assert.equal(five.payAfterSecondTime, 7858);

const six = simulateShop(140000, 6);
assert.equal(six.feeTotal, 5712);
assert.equal(six.payFirstTime, 24287);
assert.equal(six.payAfterSecondTime, 24285);

assert.equal(simulateShop(499, 3), null);
assert.equal(simulateShop(38000, 4), null);

console.log("installment checks passed");

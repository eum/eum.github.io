/**
 * Rakuten Card in-store installment totals.
 * Same fee rule as the official simulator: floor(amount * 0.0068 * payments).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.SHOP_PAYMENTS = api.SHOP_PAYMENTS;
  root.simulateShop = api.simulateShop;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const SHOP_PAYMENTS = [3, 5, 6, 10, 12, 15, 18, 20, 24, 30, 36];
  const APR = {
    3: "12.25",
    5: "13.50",
    6: "13.75",
    10: "14.50",
    12: "14.75",
    15: "15.00",
    18: "15.00",
    20: "15.00",
    24: "15.00",
    30: "15.00",
    36: "15.00",
  };
  const FEE_PER_100 = {
    3: "2.04",
    5: "3.40",
    6: "4.08",
    10: "6.80",
    12: "8.16",
    15: "10.20",
    18: "12.24",
    20: "13.60",
    24: "16.32",
    30: "20.40",
    36: "24.48",
  };

  function simulateShop(amountYen, payments) {
    if (!Number.isInteger(amountYen) || amountYen < 500 || amountYen > 10000000) return null;
    if (!SHOP_PAYMENTS.includes(payments)) return null;
    const feeTotal = Math.floor(amountYen * 0.0068 * payments);
    const payAmountTotal = amountYen + feeTotal;
    const payAfterSecondTime = Math.floor(payAmountTotal / payments);
    const payFirstTime = payAmountTotal - payAfterSecondTime * (payments - 1);
    return {
      payments,
      amountYen,
      feeTotal,
      feeAverage: Math.floor(feeTotal / payments),
      payAmountTotal,
      payFirstTime,
      payAfterSecondTime,
      annualRatePercent: APR[payments],
      feePer100Yen: FEE_PER_100[payments],
    };
  }

  return { SHOP_PAYMENTS, simulateShop };
});

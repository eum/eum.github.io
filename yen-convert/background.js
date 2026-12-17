importScripts("parse-amount.js", "installment.js");

const ROOT_ID = "yen-convert";
const RESULT_ID = "yen-convert-result";
const INSTALL_ROOT_ID = "rakuten-installment";
const RATE_URL =
  "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/jpy.min.json";

let ratesPromise = null;
let menuQueue = Promise.resolve();
let menusBuilt = false;

function enqueue(task) {
  const run = menuQueue.then(task, task);
  menuQueue = run.then(
    () => {},
    () => {},
  );
  return run;
}

function chromeCall(fn) {
  return new Promise((resolve, reject) => {
    fn(() => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve();
    });
  });
}

function menuItem(id, title, parentId) {
  return {
    id,
    title,
    contexts: ["selection"],
    parentId,
    visible: false,
  };
}

async function rebuildMenus() {
  await chromeCall((done) => chrome.contextMenus.removeAll(done));
  await chromeCall((done) =>
    chrome.contextMenus.create(
      {
        id: ROOT_ID,
        title: "엔화로 환산",
        contexts: ["selection"],
        visible: false,
      },
      done,
    ),
  );
  await chromeCall((done) =>
    chrome.contextMenus.create(menuItem(RESULT_ID, "계산 중", ROOT_ID), done),
  );
  for (const alt of DOLLAR_ALTERNATES) {
    await chromeCall((done) =>
      chrome.contextMenus.create(
        menuItem(`yen-convert-${alt.code}`, alt.label, ROOT_ID),
        done,
      ),
    );
  }
  await chromeCall((done) =>
    chrome.contextMenus.create(
      {
        id: INSTALL_ROOT_ID,
        title: "라쿠텐 할부 · 매장",
        contexts: ["selection"],
        visible: false,
      },
      done,
    ),
  );
  for (const payments of SHOP_PAYMENTS) {
    await chromeCall((done) =>
      chrome.contextMenus.create(
        menuItem(`rakuten-install-${payments}`, `${payments}회`, INSTALL_ROOT_ID),
        done,
      ),
    );
  }
  menusBuilt = true;
}

async function ensureMenus() {
  if (menusBuilt) return;
  try {
    await chromeCall((done) =>
      chrome.contextMenus.update(ROOT_ID, { title: "엔화로 환산" }, done),
    );
    menusBuilt = true;
  } catch {
    await rebuildMenus();
  }
}

chrome.runtime.onInstalled.addListener(() => {
  enqueue(async () => {
    menusBuilt = false;
    await rebuildMenus();
    await refreshRates(true);
  });
});

async function refreshRates(force) {
  const stored = await chrome.storage.local.get("yenRates");
  const cached = stored.yenRates;
  const fresh =
    cached &&
    typeof cached.fetchedAt === "number" &&
    Date.now() - cached.fetchedAt < 6 * 60 * 60 * 1000;
  if (cached && fresh && !force) return cached;
  const response = await fetch(RATE_URL);
  if (!response.ok) throw new Error("rate fetch failed");
  const body = await response.json();
  const next = {
    date: body.date,
    perYen: body.jpy,
    fetchedAt: Date.now(),
  };
  await chrome.storage.local.set({ yenRates: next });
  return next;
}

function getRates() {
  if (!ratesPromise) {
    ratesPromise = refreshRates(false).catch((error) => {
      ratesPromise = null;
      throw error;
    });
  }
  return ratesPromise;
}

function formatAmount(value) {
  const rounded = Math.round(value);
  return rounded.toLocaleString("ko-KR");
}

function formatRate(yenPerUnit) {
  if (yenPerUnit >= 100) return `${Math.round(yenPerUnit).toLocaleString("ko-KR")}엔`;
  if (yenPerUnit >= 1) return `${yenPerUnit.toFixed(2)}엔`;
  return `${yenPerUnit.toFixed(4)}엔`;
}

function amountWithUnit(amount, label) {
  const gap = [...label].length > 1 ? " " : "";
  return `${formatAmount(amount)}${gap}${label}`;
}

function lineFor(parsed, rates, code, label) {
  const shown = amountWithUnit(parsed.amount, label);
  if (!rates) return `${shown} 환율을 불러오지 못했습니다`;
  if (code === "jpy") return `${formatAmount(parsed.amount)}엔 (이미 엔화)`;
  const yen = toYen(parsed.amount, code, rates.perYen);
  if (yen === null) return `${shown} 환율 정보가 없습니다`;
  return `${shown} → ${formatAmount(yen)}엔`;
}

async function updateItem(id, props) {
  await ensureMenus();
  try {
    await chromeCall((done) => chrome.contextMenus.update(id, props, done));
  } catch (error) {
    if (!/cannot find menu item/i.test(error.message)) throw error;
    await rebuildMenus();
    await chromeCall((done) => chrome.contextMenus.update(id, props, done));
  }
}

function yenAmountOf(parsed, rates) {
  if (parsed.code === "jpy") return Math.round(parsed.amount);
  if (!rates) return null;
  const yen = toYen(parsed.amount, parsed.code, rates.perYen);
  if (yen === null) return null;
  return Math.round(yen);
}

function installmentTitle(plan) {
  const monthly =
    plan.payFirstTime === plan.payAfterSecondTime
      ? `매회 ${formatAmount(plan.payAfterSecondTime)}엔`
      : `첫 회 ${formatAmount(plan.payFirstTime)}엔`;
  return `${plan.payments}회 · 수수료 ${formatAmount(plan.feeTotal)}엔 · ${monthly}`;
}

async function updateMenu(text) {
  const parsed = parseAmount(text || "");
  if (!parsed) {
    await updateItem(ROOT_ID, { visible: false });
    await updateItem(INSTALL_ROOT_ID, { visible: false });
    return;
  }
  let rates = null;
  try {
    rates = await getRates();
  } catch {
    rates = null;
  }
  const showAlts = parsed.ambiguousDollar && parsed.code === "usd";
  await updateItem(ROOT_ID, { visible: true, title: "엔화로 환산" });
  await updateItem(RESULT_ID, {
    visible: true,
    title: lineFor(parsed, rates, parsed.code, parsed.label),
  });
  for (const alt of DOLLAR_ALTERNATES) {
    await updateItem(`yen-convert-${alt.code}`, {
      visible: showAlts,
      title: showAlts ? lineFor(parsed, rates, alt.code, alt.label) : alt.label,
    });
  }

  const yenAmount = yenAmountOf(parsed, rates);
  const canInstall = yenAmount !== null && yenAmount >= 500 && yenAmount <= 10000000;
  const installTitle =
    parsed.code === "jpy" || yenAmount === null
      ? "라쿠텐 할부 · 매장"
      : `라쿠텐 할부 · ${formatAmount(yenAmount)}엔 기준`;
  await updateItem(INSTALL_ROOT_ID, { visible: canInstall, title: installTitle });
  if (!canInstall) return;
  for (const payments of SHOP_PAYMENTS) {
    const plan = simulateShop(yenAmount, payments);
    await updateItem(`rakuten-install-${payments}`, {
      visible: true,
      title: plan ? installmentTitle(plan) : `${payments}회`,
    });
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== "selection") return;
  enqueue(() => updateMenu(message.text)).then(
    () => sendResponse({ ok: true }),
    () => sendResponse({ ok: false }),
  );
  return true;
});

function detailFor(parsed, rates, code, label) {
  if (code === "jpy") {
    return {
      message: `${formatAmount(parsed.amount)}엔입니다. 이미 엔화라 환율을 곱하지 않았습니다.`,
      copyText: String(Math.round(parsed.amount)),
    };
  }
  const yen = rates ? toYen(parsed.amount, code, rates.perYen) : null;
  if (!rates || yen === null) {
    return {
      message: "환율을 가져오지 못했습니다. 잠시 뒤 다시 선택해 주세요.",
      copyText: "",
    };
  }
  const perUnit = 1 / rates.perYen[code];
  const rounded = Math.round(yen);
  const unitGap = [...label].length > 1 ? " " : "";
  return {
    message: [
      `${amountWithUnit(parsed.amount, label)} → ${formatAmount(rounded)}엔`,
      `1${unitGap}${label} = ${formatRate(perUnit)}`,
      `기준일 ${rates.date}`,
      "참고 환율이며 실제 환전과 다를 수 있습니다.",
    ].join("\n"),
    copyText: String(rounded),
  };
}

function showYenToast(message, copyText, copiedNote) {
  const previous = document.getElementById("yen-convert-toast");
  if (previous) previous.remove();
  const host = document.createElement("div");
  host.id = "yen-convert-toast";
  host.style.cssText =
    "all:initial;position:fixed;z-index:2147483647;right:16px;bottom:16px;";
  const shadow = host.attachShadow({ mode: "open" });
  const box = document.createElement("div");
  box.textContent = message;
  box.style.cssText = [
    "all:initial",
    "display:block",
    "box-sizing:border-box",
    "max-width:320px",
    "padding:12px 14px",
    "border:1px solid #e4e4e4",
    "border-radius:12px",
    "background:#ffffff",
    "color:#1c1c1c",
    "font:13px/1.5 sans-serif",
    "white-space:pre-line",
    "box-shadow:0 10px 28px rgba(0,0,0,.16)",
  ].join(";");
  shadow.appendChild(box);
  document.documentElement.appendChild(host);
  if (copyText) {
    navigator.clipboard?.writeText(copyText).then(
      () => {
        box.textContent = `${message}\n${copiedNote || "엔화 금액을 복사했습니다."}`;
      },
      () => {},
    );
  }
  setTimeout(() => host.remove(), 7000);
}

function installmentDetail(parsed, rates, payments) {
  const yenAmount = yenAmountOf(parsed, rates);
  const plan = yenAmount === null ? null : simulateShop(yenAmount, payments);
  if (!plan) {
    return {
      message: "할부를 계산하지 못했습니다. 500엔 이상 1,000만엔 이하의 금액인지 확인해 주세요.",
      copyText: "",
      copiedNote: "",
    };
  }
  const lines = [
    "라쿠텐 카드 · 매장에서 분할 지정",
    `${formatAmount(plan.amountYen)}엔 · ${plan.payments}회`,
    `수수료 ${formatAmount(plan.feeTotal)}엔`,
    `지불 총액 ${formatAmount(plan.payAmountTotal)}엔`,
  ];
  if (plan.payFirstTime === plan.payAfterSecondTime) {
    lines.push(`매회 ${formatAmount(plan.payAfterSecondTime)}엔`);
  } else {
    lines.push(`첫 회 ${formatAmount(plan.payFirstTime)}엔`);
    lines.push(`2회차부터 ${formatAmount(plan.payAfterSecondTime)}엔`);
  }
  lines.push(`실질연율 ${plan.annualRatePercent}% · 100엔당 ${plan.feePer100Yen}엔`);
  if (parsed.code !== "jpy") {
    lines.push(`${amountWithUnit(parsed.amount, parsed.label)}을 ${formatAmount(yenAmount)}엔으로 환산한 뒤 계산했습니다.`);
  }
  lines.push("참고 금액이며 실제 청구와 다를 수 있습니다.");
  return {
    message: lines.join("\n"),
    copyText: String(plan.payAfterSecondTime),
    copiedNote: "월 납부액을 복사했습니다.",
  };
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const parsed = parseAmount(info.selectionText || "");
  if (!parsed || !tab?.id) return;
  let rates = null;
  try {
    rates = await getRates();
  } catch {
    rates = null;
  }
  const menuId = String(info.menuItemId);
  let detail;
  if (menuId.startsWith("rakuten-install-")) {
    detail = installmentDetail(parsed, rates, Number(menuId.replace("rakuten-install-", "")));
  } else {
    let code = parsed.code;
    let label = parsed.label;
    if (menuId !== RESULT_ID && menuId.startsWith("yen-convert-")) {
      code = menuId.replace("yen-convert-", "");
      label = DOLLAR_ALTERNATES.find((item) => item.code === code)?.label || code.toUpperCase();
    }
    detail = detailFor(parsed, rates, code, label);
    detail.copiedNote = "엔화 금액을 복사했습니다.";
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: showYenToast,
      args: [detail.message, detail.copyText, detail.copiedNote || ""],
    });
  } catch {
    // The menu title already shows the amount when the page blocks scripts.
  }
});

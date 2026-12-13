importScripts("parse-amount.js");

const ROOT_ID = "yen-convert";
const RESULT_ID = "yen-convert-result";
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

async function updateMenu(text) {
  const parsed = parseAmount(text || "");
  if (!parsed) {
    await updateItem(ROOT_ID, { visible: false });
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

function showYenToast(message, copyText) {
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
        box.textContent = `${message}\n엔화 금액을 복사했습니다.`;
      },
      () => {},
    );
  }
  setTimeout(() => host.remove(), 7000);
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
  let code = parsed.code;
  let label = parsed.label;
  if (info.menuItemId !== RESULT_ID && String(info.menuItemId).startsWith("yen-convert-")) {
    code = String(info.menuItemId).replace("yen-convert-", "");
    label = DOLLAR_ALTERNATES.find((item) => item.code === code)?.label || code.toUpperCase();
  }
  const detail = detailFor(parsed, rates, code, label);
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: showYenToast,
      args: [detail.message, detail.copyText],
    });
  } catch {
    // The menu title already shows the amount when the page blocks scripts.
  }
});

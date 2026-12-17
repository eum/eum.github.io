let lastText = null;

function publishSelection() {
  const text = String(window.getSelection() || "").trim();
  if (text === lastText) return;
  lastText = text;
  chrome.runtime.sendMessage({ type: "selection", text }, () => {
    void chrome.runtime.lastError;
  });
}

document.addEventListener("selectionchange", publishSelection);
document.addEventListener(
  "contextmenu",
  () => {
    lastText = null;
    publishSelection();
  },
  true,
);

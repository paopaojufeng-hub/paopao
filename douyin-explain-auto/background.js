const ALARM = "douyin-explain-cycle";
let targetTabId = null;

async function restoreTarget() {
  if (targetTabId != null) return targetTabId;
  const data = await chrome.storage.local.get(["targetTabId"]);
  targetTabId = data.targetTabId ?? null;
  return targetTabId;
}

async function sendToTarget(message) {
  const tabId = await restoreTarget();
  if (tabId == null) return;
  try {
    await chrome.tabs.sendMessage(tabId, message);
  } catch {
    await chrome.alarms.clear(ALARM);
    await chrome.storage.local.set({ running: false });
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "START") {
    targetTabId = sender.tab?.id ?? null;
    chrome.storage.local.set({ running: true, targetTabId });
    chrome.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: 1 });
    sendResponse({ ok: true });
    return;
  }
  if (message?.type === "STOP") {
    chrome.alarms.clear(ALARM);
    chrome.storage.local.set({ running: false });
    sendResponse({ ok: true });
    return;
  }
  if (message?.type === "RESTART_AFTER_1S") {
    const tabId = sender.tab?.id;
    setTimeout(() => {
      if (tabId != null) chrome.tabs.sendMessage(tabId, { type: "DO_RESTART" }).catch(() => {});
    }, 1000);
    sendResponse({ ok: true });
    return;
  }
  if (message?.type === "GET_STATUS") {
    chrome.storage.local.get(["running"], ({ running }) => sendResponse({ running: !!running }));
    return true;
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) sendToTarget({ type: "DO_CANCEL" });
});

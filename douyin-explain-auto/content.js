(() => {
  if (window.__douyinExplainAutoLoaded) return;
  window.__douyinExplainAutoLoaded = true;

  const INTERVAL_MS = 60_000;
  const RESTART_DELAY_MS = 1_000;
  let running = false;
  let nextAt = 0;
  let targetHint = "";
  let pendingRow = null;

  const exactText = (el) => (el?.innerText || el?.textContent || "").replace(/\s+/g, "");
  const visible = (el) => {
    if (!(el instanceof HTMLElement)) return false;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.display !== "none" && s.visibility !== "hidden";
  };
  const clickable = (el) =>
    el?.closest?.("button,[role='button'],a") || el;

  function buttonsNamed(name, root = document) {
    return [...root.querySelectorAll("button,[role='button'],a")]
      .filter(visible)
      .filter((el) => exactText(el) === name);
  }

  function findRow(el) {
    const semantic = el.closest("tr,[role='row']");
    if (semantic) return semantic;
    let node = el.parentElement;
    let fallback = node;
    while (node && node !== document.body) {
      const text = exactText(node);
      if (text.includes("下架") && (text.includes("更多数据") || text.includes("营销活动"))) {
        fallback = node;
        if (node.getBoundingClientRect().height < 260) return node;
      }
      node = node.parentElement;
    }
    return fallback;
  }

  function rowHint(row) {
    const text = (row?.innerText || "").replace(/\s+/g, " ").trim();
    return text.slice(0, 80);
  }

  function findTargetRowByHint() {
    if (!targetHint) return null;
    const candidates = [...document.querySelectorAll("tr,[role='row'],div")]
      .filter(visible)
      .filter((el) => (el.innerText || "").replace(/\s+/g, " ").includes(targetHint.slice(0, 24)))
      .sort((a, b) => a.getBoundingClientRect().height - b.getBoundingClientRect().height);
    return candidates[0] || null;
  }

  function currentCancelButton() {
    const all = buttonsNamed("取消讲解");
    return all.length === 1 ? all[0] : null;
  }

  function setStatus(message, tone = "normal") {
    const status = document.getElementById("__dea_status");
    if (!status) return;
    status.textContent = message;
    status.style.color = tone === "error" ? "#ff4d4f" : tone === "ok" ? "#18a058" : "#555";
  }

  function updateCountdown() {
    if (!running) return;
    const remaining = Math.max(0, Math.ceil((nextAt - Date.now()) / 1000));
    setStatus(`运行中：${remaining} 秒后切换`, "ok");
  }

  async function cancelCycle() {
    if (!running) return;
    const cancel = currentCancelButton();
    if (!cancel) {
      setStatus("未找到唯一的“取消讲解”，已暂停", "error");
      stop();
      return;
    }

    const row = findRow(cancel);
    pendingRow = row;
    targetHint = rowHint(row);
    clickable(cancel).click();
    setStatus("已取消，1 秒后重新讲解…");
    chrome.runtime.sendMessage({ type: "RESTART_AFTER_1S" });
  }

  function restartCycle() {
    if (!running) return;

    let targetRow = pendingRow?.isConnected ? pendingRow : findTargetRowByHint();
    let explain = targetRow ? buttonsNamed("讲解", targetRow)[0] : null;
    if (!explain) {
      const allExplain = buttonsNamed("讲解");
      if (allExplain.length === 1) explain = allExplain[0];
    }
    if (!explain) {
      setStatus("未找到同一商品的“讲解”，已暂停", "error");
      stop();
      return;
    }

    clickable(explain).click();
    nextAt = Date.now() + INTERVAL_MS;
    setStatus("已重新讲解；60 秒后再次切换", "ok");
  }

  function start() {
    if (running) return;
    const cancel = currentCancelButton();
    if (!cancel) {
      setStatus("请先手动让一个商品处于“讲解中”", "error");
      return;
    }
    running = true;
    nextAt = Date.now() + INTERVAL_MS;
    chrome.runtime.sendMessage({ type: "START" });
    render();
  }

  function stop() {
    running = false;
    nextAt = 0;
    chrome.runtime.sendMessage({ type: "STOP" });
    render();
  }

  function render() {
    const button = document.getElementById("__dea_toggle");
    if (!button) return;
    button.textContent = running ? "停止自动切换" : "开始自动切换";
    button.style.background = running ? "#ff4d4f" : "#1677ff";
    if (!running) setStatus("已停止");
  }

  function mountPanel() {
    if (document.getElementById("__dea_panel")) return;
    const panel = document.createElement("div");
    panel.id = "__dea_panel";
    panel.style.cssText = [
      "position:fixed", "right:24px", "bottom:24px", "z-index:2147483647",
      "width:220px", "padding:14px", "background:#fff", "border:1px solid #d9d9d9",
      "border-radius:10px", "box-shadow:0 6px 24px rgba(0,0,0,.18)",
      "font:14px/1.45 system-ui,-apple-system,'Microsoft YaHei',sans-serif"
    ].join(";");
    panel.innerHTML = `
      <div style="font-weight:700;margin-bottom:8px">自动讲解切换</div>
      <div id="__dea_status" style="font-size:12px;margin-bottom:10px;color:#555">已停止</div>
      <button id="__dea_toggle" style="width:100%;border:0;border-radius:6px;padding:8px;color:#fff;cursor:pointer"></button>
      <div style="font-size:11px;color:#999;margin-top:8px">每60秒取消，1秒后重新讲解<br>后台运行，不占用鼠标</div>
    `;
    document.body.appendChild(panel);
    panel.querySelector("#__dea_toggle").addEventListener("click", () => running ? stop() : start());
    render();
  }

  mountPanel();
  setInterval(updateCountdown, 500);
  new MutationObserver(mountPanel).observe(document.documentElement, { childList: true, subtree: true });
  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "DO_CANCEL") cancelCycle();
    if (message?.type === "DO_RESTART") restartCycle();
  });
  chrome.runtime.sendMessage({ type: "GET_STATUS" }, (status) => {
    if (status?.running) {
      running = true;
      nextAt = Date.now() + INTERVAL_MS;
      render();
    }
  });
})();

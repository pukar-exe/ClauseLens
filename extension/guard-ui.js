// A small, optional in-page reminder. Only runs on sites the user enabled.
// A closed shadow root keeps the site's styles away from our interface.
(() => {
  if (!window.clauseLensSmartGuard || window.clauseLensGuardUI) return;
  window.clauseLensGuardUI = true;
  const guard = window.clauseLensSmartGuard;
  let host;

  function node(tag, text) {
    const item = document.createElement(tag);
    item.textContent = text;
    return item;
  }

  function close() {
    if (host) host.remove();
    host = null;
  }

  function addButton(parent, text, task) {
    const button = node("button", text);
    button.type = "button";
    button.addEventListener("click", async event => {
      if (!event.isTrusted) return; // page scripts must not activate our controls
      button.disabled = true;
      try { await task(); }
      finally { button.disabled = false; }
    });
    parent.append(button);
  }

  chrome.runtime.onMessage.addListener(message => {
    if (message.type === "guard-visibility" && !message.enabled || message.type === "guard-dismissed") close();
  });

  guard.onDetected(detection => {
    close();
    host = document.createElement("div");
    host.setAttribute("data-clauselens-reminder", "");
    host.style.cssText = "all:initial;position:fixed;bottom:18px;right:18px;z-index:2147483647;max-width:calc(100vw - 36px);";
    const shadow = host.attachShadow({ mode: "closed" });
    const style = node("style", `
      * { box-sizing:border-box; }
      .panel { width:330px;max-width:100%;max-height:calc(100vh - 36px);overflow:auto;padding:18px;border:1px solid #cce6d8;border-radius:18px;background:#fff;color:#132c20;box-shadow:0 8px 35px #10271d35;font:14px/1.45 system-ui,sans-serif; }
      .brand { display:flex;align-items:center;gap:8px;font-size:15px;font-weight:750;color:#126542; }
      .mark { display:grid;place-items:center;background:#d3f7df;border-radius:9px;width:28px;height:28px; }
      h2 { font-size:18px;margin:12px 0 6px;line-height:1.25; }
      p { margin:6px 0 12px;color:#435e50;overflow-wrap:anywhere; }
      button { font:inherit;display:inline-block;margin:4px 4px 0 0;padding:9px 12px;border-radius:8px;border:1px solid #b6d7c5;background:#e4f7eb;color:#104c2d;cursor:pointer; }
      button:disabled { opacity:.65;cursor:wait; } button:focus-visible { outline:2px solid #17874d;outline-offset:2px; }
      .links button { width:100%;text-align:left;background:#116943;color:white;border-color:#116943; }
      .actions { display:flex;flex-wrap:wrap; } .risk { font-weight:750;color:#7c2820; }
    `);
    const panel = node("section", "");
    panel.className = "panel";
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "ClauseLens agreement reminder");
    const brand = node("div", "");
    brand.className = "brand";
    const mark = node("span", "✓"); mark.className = "mark";
    brand.append(mark, node("span", "ClauseLens · Smart Guard"));
    panel.append(brand, node("h2", "Before you agree"), node("p", "This page may ask you to accept terms, start a trial or register. Review the policy first."));
    const links = node("div", ""); links.className = "links";
    const status = node("p", "Analysis stays on your device."); status.setAttribute("role", "status");
    const result = node("div", "");
    const read = async url => {
      status.textContent = "Reading the policy…";
      result.replaceChildren();
      const answer = await guard.analyze(url);
      if (!answer?.ok || !answer.report) {
        status.textContent = answer?.message || "Could not read the policy. Open the extension to try again.";
        return;
      }
      const report = answer.report;
      status.textContent = report.score === null ? "Not rated — " + report.summary : report.score + "/100 · " + report.level + " risk";
      for (const finding of report.clauses.filter(item => item.severity !== "good").slice(0, 3)) {
        result.append(node("p", finding.title + " — " + finding.plain));
      }
      addButton(result, "Open full report", () => guard.viewReport(report.id));
      result.append(node("p", "Record your decision in the extension. This reminder does not accept or decline for you."));
    };
    for (const link of detection.links) addButton(links, "Review " + link.label, () => read(link.url));
    if (!detection.links.length) addButton(links, "Review this page", () => read(""));
    const actions = node("div", ""); actions.className = "actions";
    addButton(actions, "Dismiss", async () => { await guard.dismiss(); close(); });
    addButton(actions, "Pause", async () => { await guard.pause(); close(); });
    panel.append(links, status, result, actions);
    shadow.append(style, panel);
    document.documentElement.append(host);
  });
})();

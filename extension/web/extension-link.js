// The installed extension initiates every read or save. Never send a cookie or token.
(async () => {
  if (location.origin !== CONFIG.apiBaseUrl || location.hostname !== "localhost" || location.port !== "3000") return;
  const status = document.getElementById("extension-status");
  const check = document.getElementById("connect-extension");
  let port;
  const account = new OnlineAccount();
  async function connect() {
    if (port) return;
    status.textContent = "Extension unavailable. Load the extracted ZIP or reload ClauseLens in Extensions.";
    if (!globalThis.chrome?.runtime?.connect) return;
    try {
      const key = await (await fetch("/extension-key.json", {cache:"no-store"})).json();
      const hash = await crypto.subtle.digest("SHA-256", Uint8Array.from(atob(key), c => c.charCodeAt(0)));
      const id = Array.from(new Uint8Array(hash).slice(0, 16), byte =>
        String.fromCharCode(97 + (byte >> 4), 97 + (byte & 15))).join("");
      if (port) return;
      const channel = chrome.runtime.connect(id, { name: "clauselens-library" });
      port = channel;
      channel.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        port = null;
        check.hidden = false;
        status.textContent = "Extension disconnected. Reconnect after loading or reloading the extension.";
      });
      channel.onMessage.addListener(async request => {
        if (request.connected) {
          status.textContent = "ClauseLens extension connected (" + request.version + ")";
          check.hidden = true;
          return;
        }
        const {id, action, report} = request;
        let result;
        try {
          const user = await account.getCurrentUser();
          if (action === "user") result = user;
          else if (!user) throw Error("Log in on the ClauseLens website first.");
          else if (action === "reports") result = await account.getReports();
          else if (action === "save" && report.expectedUserId === user.id) {
            result = await account.saveReport(report);
            window.dispatchEvent(new Event("clauselens-saved"));
            const updates = new BroadcastChannel("clauselens-refresh");
            updates.postMessage("reports");
            updates.close();
          } else throw Error("Account changed. Confirm your destination again.");
        } catch (error) {
          if (port === channel) channel.postMessage({id, error:error.message});
          return;
        }
        if (port === channel) channel.postMessage({id, result});
      });
    } catch { port = null; }
  }
  check.addEventListener("click", connect);
  window.addEventListener("pageshow", connect);
  window.addEventListener("focus", connect);
  await connect();
})();

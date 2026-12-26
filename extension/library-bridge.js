// A website may answer a request from the extension. It cannot read local storage.
const siteConnections = new Set();
chrome.runtime.onConnectExternal.addListener(port => {
  const sender = port.sender;
  if (port.name !== "clauselens-library" || sender.frameId !== 0 ||
      sender.origin !== CONFIG.apiBaseUrl || new URL(sender.url).origin !== CONFIG.apiBaseUrl) {
    port.disconnect();
    return;
  }
  siteConnections.add(port);
  port.onDisconnect.addListener(() => siteConnections.delete(port));
  port.postMessage({ connected: true, version: chrome.runtime.getManifest().version });
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message.type !== "library-request" || sender.id !== chrome.runtime.id ||
      !["records.html","library.html"].some(file => sender.url?.split("#")[0] === chrome.runtime.getURL(file))) return;
  const port = Array.from(siteConnections).at(-1);
  if (!port) {
    respond({ offline: true });
    return;
  }
  const id = crypto.randomUUID();
  const finish = result => {
    clearTimeout(timer);
    port.onMessage.removeListener(receive);
    port.onDisconnect.removeListener(disconnected);
    respond(result);
  };
  const receive = reply => { if (reply.id === id) finish(reply); };
  const disconnected = () => finish({ error: "Website disconnected. Reopen ClauseLens and try again." });
  const timer = setTimeout(disconnected, 30000);
  port.onDisconnect.addListener(disconnected);
  port.onMessage.addListener(receive);
  port.postMessage({ id, action: message.action, report: message.report });
  return true;
});

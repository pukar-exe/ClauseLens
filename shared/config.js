// All settings live here, so you only change one file.
const CONFIG = {
  // "local"   = rules that run on this device (default, most private)
  // "byok"    = "bring your own key": the user's own AI account
  // "backend" = your own server, when you build one
  mode: "local",

  apiBaseUrl: "",          // for "backend" mode, e.g. "https://api.example.com"
  timeoutMs: 30000,        // give up on a network request after 30 seconds
  fallbackToLocal: true,   // if AI or the server fails, use the local rules

  // Leave empty to use the copy of the web app inside the extension.
  // After you put the site online, write its address here.
  webAppUrl: "",

  minCharacters: 200,
  maxCharacters: 300000,
  maxAiCharacters: 60000,
  maxHandoffCharacters: 150000,
  maxHistoryItems: 20
};

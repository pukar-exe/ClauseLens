// All settings live here, so you only change one file.
const CONFIG = {
  // "local"   = rules that run on this device (default, most private)
  // "byok"    = "bring your own key": the user's own AI account
  // "backend" = our own server (see the server/ folder)
  mode: "local",

  apiBaseUrl: "http://localhost:3000", // our server, with no / at the end
  timeoutMs: 30000,        // give up on a network request after 30 seconds
  fallbackToLocal: true,   // if AI or the server fails, use the local rules

  minCharacters: 200,
  maxCharacters: 300000,        // the most text we send to a server or an AI
  maxLocalCharacters: 2000000,  // the local rules cost nothing, so they may read more
  maxHistoryItems: 20,

  // Long texts are cut into sections for the AI. One section = one AI request.
  sectionCharacters: 60000,
  maxSections: 6,

  // How the score is made. The worst finding picks the row.
  // "start" is the score for one finding, and "max" is where that row ends.
  scoreRows: {
    high: { start: 67, max: 100 },
    medium: { start: 34, max: 66 },
    low: { start: 5, max: 33 }
  },
  // Every other finding adds a few points.
  extraPoints: { high: 6, medium: 2, low: 1 }
};


// Use one cookie host for the website, Live Server and extension.
if (typeof location !== "undefined" && ["http:", "https:"].includes(location.protocol)) {
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  if (local && ["3000", "5500"].includes(location.port) && location.origin !== CONFIG.apiBaseUrl) {
    const page = location.pathname.endsWith("/dashboard.html") ? "/dashboard.html" : "/index.html";
    location.replace(CONFIG.apiBaseUrl + page + location.hash);
  } else {
    CONFIG.apiBaseUrl = location.origin;
  }
}
CONFIG.dashboardUrl = CONFIG.apiBaseUrl + "/dashboard.html";

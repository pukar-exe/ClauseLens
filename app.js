// Vercel imports the Express app, rather than starting a permanent listener.
const express = require("express");
const { createApp, readSettings } = require("./server/server.js");
module.exports = createApp(readSettings(process.env), undefined, express()).app;

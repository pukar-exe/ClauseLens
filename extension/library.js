// Support bookmarks from older installations.
openLibrary(location.hash === "#agreements" ? "agreements" : "reports").then(() => window.close());

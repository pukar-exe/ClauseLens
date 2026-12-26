// popup.js puts this file into the page only after the user clicks.
// It can read the page's text, and add or remove highlights.
(function () {
  if (window.termsGuardPage) return; // already added to this page

  const SKIP_TAGS = ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TEXTAREA", "INPUT", "SELECT", "SVG", "IFRAME"];
  const BLOCK_TAGS = ["P", "DIV", "LI", "UL", "OL", "H1", "H2", "H3", "H4", "H5", "H6", "TR", "TD", "SECTION", "ARTICLE", "BR", "DT", "DD", "HEADER", "FOOTER", "MAIN", "NAV"];
  const COLORS = { high: "#ff8f70", medium: "#ffd37d", low: "#c3dde4", good: "#a9f0b6" };
  let marks = [];

  // Some sites hide text inside a "shadow root". Chrome lets extensions open it.
  function getShadowRoot(element) {
    try { return chrome.dom.openOrClosedShadowRoot(element); } catch { return element.shadowRoot; }
  }

  // Walks through the page and collects every piece of text.
  // A null in the list means "start a new line here".
  function collectTextNodes(parent, list) {
    for (const child of parent.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        list.push(child);
      } else if (child.nodeType === Node.ELEMENT_NODE && !SKIP_TAGS.includes(child.tagName.toUpperCase())) {
        const isBlock = BLOCK_TAGS.includes(child.tagName);
        if (isBlock) list.push(null);
        const shadowRoot = getShadowRoot(child);
        if (shadowRoot) collectTextNodes(shadowRoot, list);
        collectTextNodes(child, list);
        if (isBlock) list.push(null);
      }
    }
    return list;
  }

  function getText() {
    if (!document.body) return "";
    return collectTextNodes(document.body, [])
      .map((node) => (node ? node.data.replace(/\s+/g, " ") : "\n"))
      .join("")
      .replace(/ *\n[ \n]*/g, "\n")
      .trim();
  }

  // Finds a quote on the page, even when it is spread over bold text or links.
  // We compare without spaces and remember where each character came from.
  function highlightQuote(quote, severity, title) {
    const places = [];
    let pageText = "";
    for (const node of collectTextNodes(document.body, [])) {
      if (!node) continue;
      for (let i = 0; i < node.data.length; i++) {
        if (/\s/.test(node.data[i])) continue;
        pageText += node.data[i];
        places.push({ node: node, index: i });
      }
    }

    const search = quote.replace(/\s+/g, "");
    const start = search ? pageText.indexOf(search) : -1;
    if (start === -1) return false;

    // Work out which part of each text node belongs to the quote.
    const parts = new Map();
    for (const place of places.slice(start, start + search.length)) {
      if (!parts.has(place.node)) parts.set(place.node, { from: place.index, to: place.index });
      parts.get(place.node).to = place.index;
    }

    for (const [node, part] of parts) {
      // Do not put a highlight inside another highlight.
      if (node.parentElement && node.parentElement.closest("mark[data-termsguard]")) continue;
      const range = document.createRange();
      range.setStart(node, part.from);
      range.setEnd(node, part.to + 1);
      const mark = document.createElement("mark");
      mark.dataset.termsguard = severity;
      mark.title = title;
      mark.style.setProperty("background-color", COLORS[severity], "important");
      mark.style.setProperty("color", "#0a2b2c", "important");
      range.surroundContents(mark);
      marks.push(mark);
    }
    return true;
  }

  function clearHighlights() {
    for (const mark of marks) {
      const parent = mark.parentNode;
      if (!parent) continue;
      mark.replaceWith(...mark.childNodes);
      parent.normalize(); // joins the split text back together
    }
    marks = [];
  }

  function highlight(clauses) {
    clearHighlights();
    let found = 0;
    for (const clause of clauses) {
      for (const quote of clause.quotes) {
        if (highlightQuote(quote, clause.severity, clause.title)) found++;
      }
    }
    return found;
  }

  function scrollToFirst() {
    if (marks[0]) marks[0].scrollIntoView({ block: "center", behavior: "smooth" });
  }

  window.termsGuardPage = {
    getText, highlight, clearHighlights, scrollToFirst,
    hasHighlights: () => marks.length > 0
  };
})();

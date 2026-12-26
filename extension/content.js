// The extension puts this file into a page only when it is needed.
// It can read the policy on the page, and add or remove highlights.
// It never reads what is typed into a field, such as a password.
(function () {
  if (window.termsGuardPage) return; // already added to this page

  // Code, pictures, and everything a person can type into
  const SKIP_TAGS = ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TEXTAREA", "INPUT", "SELECT", "OPTION", "BUTTON", "SVG", "IFRAME", "CANVAS", "VIDEO", "AUDIO"];
  const BLOCK_TAGS = ["P", "DIV", "LI", "UL", "OL", "H1", "H2", "H3", "H4", "H5", "H6", "TR", "TD", "SECTION", "ARTICLE", "BR", "DT", "DD", "HEADER", "FOOTER", "MAIN", "NAV", "DETAILS", "SUMMARY", "BLOCKQUOTE"];
  // Parts of a page that are not the policy
  const UNRELATED = "nav, aside, [role='navigation'], [role='search'], [role='complementary'], [role='banner'], [role='contentinfo'], ins.adsbygoogle, [class~='ad'], [class~='ads'], [class*='advert' i], [id*='cookie-banner' i], [class*='cookie-banner' i], [class*='cookie-consent' i], [id*='onetrust' i]";
  const POLICY_PLACES = "main, article, [role='main'], [role='dialog'], dialog, [class*='policy' i], [class*='terms' i], [class*='legal' i], [id*='policy' i], [id*='terms' i], [id*='legal' i]";
  const LEGAL_WORDS = /\b(terms|agreement|privacy|policy|personal (data|information)|liab\w+|consent|cookies|governed|subscription|arbitration)\b/gi;
  const COLORS = { high: "#ff8f70", medium: "#ffd37d", low: "#c3dde4", good: "#a9f0b6" };
  let marks = [];

  function countLegalWords(text) {
    return (text.match(LEGAL_WORDS) || []).length;
  }

  function wait(milliseconds) {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
  }

  // Some sites put text inside a "shadow root". Chrome lets extensions open it.
  function getShadowRoot(element) {
    try { return chrome.dom.openOrClosedShadowRoot(element); } catch { return element.shadowRoot; }
  }

  // ---------- Is this text visible? ----------

  // Finds the first solid color behind an element. Returns "" when a picture is behind it.
  function getColorBehind(element) {
    for (let current = element; current; current = current.parentElement) {
      const style = getComputedStyle(current);
      if (style.backgroundImage !== "none") return "";
      if (style.backgroundColor !== "rgba(0, 0, 0, 0)" && style.backgroundColor !== "transparent") return style.backgroundColor;
    }
    return "rgb(255, 255, 255)";
  }

  function hasOwnText(element) {
    for (const child of element.childNodes) {
      if (child.nodeType === Node.TEXT_NODE && child.data.trim()) return true;
    }
    return false;
  }

  // "collapsed"  = closed for now, such as a section you can open. It may be part of the policy.
  // "suspicious" = made so that people cannot see it, but a program would read it.
  function getVisibility(element) {
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return "collapsed";
    const parent = element.parentElement;
    if (parent && parent.tagName === "DETAILS" && !parent.open && element.tagName !== "SUMMARY") return "collapsed";
    if (!hasOwnText(element)) return "visible";

    if (parseFloat(style.fontSize) < 2) return "suspicious";
    if (style.position === "absolute" || style.position === "fixed") {
      const box = element.getBoundingClientRect();
      if (box.right + scrollX < 0 || box.bottom + scrollY < 0) return "suspicious";
    }
    if (style.color === getColorBehind(element)) return "suspicious";
    return "visible";
  }

  // ---------- Reading the policy ----------

  function isUnrelated(element) {
    if (element.isContentEditable || element.getAttribute("role") === "textbox") return true;
    if (element.matches(UNRELATED)) return true;
    // A header inside an article is a title. A header of the whole page is a menu.
    const isEdge = element.tagName === "HEADER" || element.tagName === "FOOTER";
    return isEdge && !element.closest("main, article");
  }

  // Walks through the page. result.lines gets the text. A null means "start a new line".
  function readElement(parent, result) {
    for (const child of parent.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        result.lines.push(child.data);
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE || SKIP_TAGS.includes(child.tagName.toUpperCase()) || isUnrelated(child)) continue;

      const visibility = getVisibility(child);
      if (visibility === "visible") {
        readChild(child, result);
        continue;
      }
      const hiddenResult = { lines: [], suspicious: result.suspicious, collapsedParts: 0 };
      readChild(child, hiddenResult);
      const hiddenText = joinLines(hiddenResult.lines);
      if (visibility === "suspicious") {
        if (hiddenText) result.suspicious.push(hiddenText);
      } else if (hiddenText.length >= 40 && countLegalWords(hiddenText) > 0) {
        result.lines.push(null, ...hiddenResult.lines, null); // a closed part of the policy
        result.collapsedParts++;
      }
    }
  }

  function readChild(element, result) {
    const isBlock = BLOCK_TAGS.includes(element.tagName);
    if (isBlock) result.lines.push(null);
    const shadowRoot = getShadowRoot(element);
    if (shadowRoot) readElement(shadowRoot, result);
    readElement(element, result);
    if (isBlock) result.lines.push(null);
  }

  function joinLines(lines) {
    return lines
      .map((line) => (line === null ? "\n" : line.replace(/\s+/g, " ")))
      .join("")
      .replace(/ *\n[ \n]*/g, "\n")
      .trim();
  }

  // Some pages contain the policy twice, for phones and for computers.
  function removeRepeatedLines(text) {
    const seen = new Set();
    const lines = text.split("\n").filter((line) => {
      if (line.length > 40 && seen.has(line)) return false;
      seen.add(line);
      return true;
    });
    return lines.join("\n");
  }

  function readPlace(element) {
    const result = { lines: [], suspicious: [], collapsedParts: 0 };
    readElement(element, result);
    result.text = removeRepeatedLines(joinLines(result.lines));
    result.legalWords = countLegalWords(result.text);
    return result;
  }

  // Looks for the smallest part of the page that still has almost all legal words.
  function readPolicy() {
    let best = readPlace(document.body);
    const enoughWords = best.legalWords * 0.8;
    if (best.legalWords < 3) return best;
    for (const place of [...document.querySelectorAll(POLICY_PLACES)].slice(0, 40)) {
      if (isUnrelated(place) || place.closest(UNRELATED)) continue;
      const result = readPlace(place);
      if (result.legalWords >= enoughWords && result.text.length < best.text.length) {
        best = { ...result, suspicious: best.suspicious };
      }
    }
    return best;
  }

  // Waits until the page has loaded and its text stops growing (5 seconds at most).
  async function readWhenReady() {
    let result = readPolicy();
    for (let i = 0; i < 10; i++) {
      const isReady = document.readyState === "complete" && result.text.length >= 200;
      if (isReady && i > 0) break;
      const oldLength = result.text.length;
      await wait(isReady ? 300 : 500);
      result = readPolicy();
      if (document.readyState === "complete" && result.text.length === oldLength && i > 2) break;
    }
    return result;
  }

  // Frames from other websites cannot be read. We only mention those that look like a policy.
  function findBlockedPolicyFrames() {
    const hosts = [];
    for (const frame of document.querySelectorAll("iframe")) {
      let isReadable = false;
      try { isReadable = Boolean(frame.contentDocument); } catch { /* blocked */ }
      const description = `${frame.src} ${frame.title} ${frame.name}`;
      const box = frame.getBoundingClientRect();
      const looksLikePolicy = /terms|privacy|policy|legal|agreement/i.test(description);
      if (!isReadable && looksLikePolicy && box.width > 200 && box.height > 100) {
        try { hosts.push(new URL(frame.src).hostname); } catch { hosts.push("another website"); }
      }
    }
    return hosts;
  }

  // Everything the extension wants to know about this frame.
  async function getPage() {
    if (!document.body || !/html|xml|text\/plain/.test(document.contentType)) {
      return { contentType: document.contentType, text: "", legalWords: 0, suspiciousText: "", collapsedParts: 0, blockedFrames: [], hasLogin: false };
    }
    const result = await readWhenReady();
    return {
      contentType: document.contentType,
      text: result.text,
      legalWords: result.legalWords,
      suspiciousText: result.suspicious.join("\n").slice(0, 20000),
      collapsedParts: result.collapsedParts,
      blockedFrames: findBlockedPolicyFrames(),
      hasLogin: document.querySelector("input[type='password']") !== null
    };
  }

  // ---------- Highlights ----------

  function collectTextNodes(parent, list) {
    for (const child of parent.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        list.push(child);
      } else if (child.nodeType === Node.ELEMENT_NODE && !SKIP_TAGS.includes(child.tagName.toUpperCase())) {
        const shadowRoot = getShadowRoot(child);
        if (shadowRoot) collectTextNodes(shadowRoot, list);
        collectTextNodes(child, list);
      }
    }
    return list;
  }

  // Makes one long text of the whole page, without spaces, and remembers
  // where each text node starts in it. This is done once for all quotes.
  function makePageIndex() {
    const nodes = [];
    const pieces = [];
    let position = 0;
    for (const node of collectTextNodes(document.body, [])) {
      const letters = node.data.replace(/\s+/g, "");
      if (!letters) continue;
      nodes.push({ node: node, start: position, end: position + letters.length });
      pieces.push(letters);
      position += letters.length;
    }
    return { nodes: nodes, text: pieces.join("") };
  }

  // Letter number 5 "without spaces" may be letter number 7 in the real text.
  function findRealPosition(text, letterNumber) {
    let count = 0;
    for (let i = 0; i < text.length; i++) {
      if (/\s/.test(text[i])) continue;
      if (count === letterNumber) return i;
      count++;
    }
    return text.length;
  }

  // Works out which part of which text node must be marked for one quote.
  function findQuoteParts(index, quote) {
    const search = quote.replace(/\s+/g, "");
    const start = search ? index.text.indexOf(search) : -1;
    if (start === -1) return [];
    const end = start + search.length;
    const parts = [];
    for (const item of index.nodes) {
      if (item.end <= start || item.start >= end) continue;
      const from = findRealPosition(item.node.data, Math.max(start, item.start) - item.start);
      const to = findRealPosition(item.node.data, Math.min(end, item.end) - item.start - 1) + 1;
      parts.push({ node: item.node, from: from, to: to });
    }
    return parts;
  }

  function overlaps(part, others) {
    return others.some((other) => other.node === part.node && part.from < other.to && part.to > other.from);
  }

  function addMark(part) {
    const range = document.createRange();
    range.setStart(part.node, part.from);
    range.setEnd(part.node, part.to);
    const mark = document.createElement("mark");
    mark.dataset.termsguard = part.severity;
    mark.title = part.title;
    mark.style.setProperty("background-color", COLORS[part.severity], "important");
    mark.style.setProperty("color", "#0a2b2c", "important");
    range.surroundContents(mark);
    return mark;
  }

  function highlight(clauses) {
    clearHighlights();
    const index = makePageIndex();
    const allParts = [];
    let found = 0;
    // The list starts with the worst findings, so they win when two quotes overlap.
    for (const clause of clauses) {
      for (const quote of clause.quotes) {
        const parts = findQuoteParts(index, quote);
        if (parts.length > 0) found++;
        for (const part of parts) {
          if (!overlaps(part, allParts)) allParts.push({ ...part, severity: clause.severity, title: clause.title });
        }
      }
    }
    // From the end to the start: a new mark then never moves the places before it.
    allParts.sort((a, b) => b.from - a.from);
    marks = allParts.map(addMark);
    return found;
  }

  function clearHighlights() {
    for (const mark of document.querySelectorAll("mark[data-termsguard]")) marks.push(mark);
    for (const mark of new Set(marks)) {
      const parent = mark.parentNode;
      if (!parent) continue;
      mark.replaceWith(...mark.childNodes);
      parent.normalize(); // joins the split text back together
    }
    marks = [];
  }

  function scrollToFirst() {
    let first = null;
    for (const mark of marks) {
      const isVisible = mark.getClientRects().length > 0;
      if (isVisible && (!first || mark.getBoundingClientRect().top < first.getBoundingClientRect().top)) first = mark;
    }
    if (first) first.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  window.termsGuardPage = {
    getPage, highlight, clearHighlights, scrollToFirst,
    hasHighlights: () => marks.length > 0
  };
})();

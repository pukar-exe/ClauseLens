// Creates a genuine JPEG report entirely in the browser. No report text leaves the device.
function createReportImage(report, page = 0, pagination = {}) {
  return new Promise((resolve, reject) => {
    if (!report || typeof document === "undefined") {
      reject(new Error("A report and browser canvas are required."));
      return;
    }

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) {
      reject(new Error("Your browser could not create an image."));
      return;
    }

    const width = 1600;
    const margin = 90;
    const textWidth = width - margin * 2;
    let y = 72;
    const blocks = [];

    function addText(text, size, bold, color) {
      context.font = `${bold ? "700" : "400"} ${size}px Arial, sans-serif`;
      context.fillStyle = color || "#17221c";
      const words = String(text || "").replace(/\s+/g, " ").trim().split(" ");
      let line = "";
      for (const word of words) {
        const candidate = line ? line + " " + word : word;
        if (context.measureText(candidate).width <= textWidth) {
          line = candidate;
        } else {
          if (line) blocks.push({ text: line, size, bold, color });
          line = "";
          for (const character of word) {
            if (context.measureText(line + character).width > textWidth) {
              blocks.push({ text: line, size, bold, color });
              line = "";
            }
            line += character;
          }
        }
      }
      if (line) blocks.push({ text: line, size, bold, color: color || "#17221c" });
    }

    addText("ClauseLens", 56, true, "#185f43");
    addText(String(report.title || "Policy analysis"), 38, true, "#17221c");
    addText("Website: " + (report.websiteName || report.sourceHost || report.title || "Not provided"), 27, false, "#4b5a52");
    addText("URL: " + (report.sourceUrl || "Not provided"), 24, false, "#4b5a52");
    const date = new Date(report.analyzedAt || report.createdAt);
    addText("Analysis date: " + (Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleString()), 24, false, "#4b5a52");
    addText("Overall risk: " + (report.score === null ? "Not rated" : report.score + "/100"), 34, true, "#17221c");
    addText("Risk classification: " + (report.level || "Not rated"), 29, true, "#17221c");

    if (report.summary) addText("Summary", 31, true, "#185f43");
    if (report.summary) addText(report.summary, 26, false, "#17221c");

    addText("Detected concerning clauses", 31, true, "#185f43");
    const concerning = (report.clauses || []).filter((clause) => clause.severity !== "good");
    if (concerning.length === 0) addText("No concerning clauses were detected.", 26, false, "#17221c");
    for (const clause of concerning) {
      addText(clause.title || "Concerning clause", 27, true, "#17221c");
      if (clause.plain) addText("Explanation: " + clause.plain, 24, false, "#4b5a52");
      if (clause.action) addText("Recommendation: " + clause.action, 24, false, "#17221c");
      for (const quote of (clause.quotes || []).slice(0, 3)) {
        addText("Original: “" + quote + "”", 22, false, "#4b5a52");
      }
    }

    const notes = (report.notes || []).concat(report.limits || []);
    if (notes.length) {
      addText("Recommendations and limitations", 31, true, "#185f43");
      for (const note of notes) addText("• " + note, 24, false, "#17221c");
    }
    addText("This is an informational summary, not legal advice. Analysis can miss important details.", 20, false, "#6a746f");

    // Bound each canvas to avoid browser size limits.
    const pages = [[]];
    let height = y;
    for (const block of blocks) {
      if (height + block.size * 1.55 > 15800) {
        pages.push([blocks[0]]);
        height = y + blocks[0].size * 1.55;
      }
      pages.at(-1).push(block);
      height += block.size * 1.55;
    }
    pagination.count = pages.length;
    height = pages[page].reduce((total, block) => total + block.size * 1.55, y);
    height = Math.max(1000, height + 120);
    canvas.width = width;
    canvas.height = height;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#edf7f1";
    context.fillRect(0, 0, width, 24);

    y = 80;
    for (const block of pages[page]) {
      context.font = `${block.bold ? "700" : "400"} ${block.size}px Arial, sans-serif`;
      context.fillStyle = block.color;
      context.fillText(block.text, margin, y);
      y += block.size * 1.55;
    }

    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not encode the JPG report.")), "image/jpeg", 0.92);
  });
}

async function downloadReportJpg(report) {
  const pagination = { count: 1 };
  const name = (String(report.title || "report").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "report") + ".jpg";
  for (let page = 0; page < pagination.count; page++) {
    const blob = await createReportImage(report, page, pagination);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = pagination.count === 1 ? name : name.slice(0, -4) + "-" + (page + 1) + ".jpg";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  return name;
}

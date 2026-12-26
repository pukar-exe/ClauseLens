// One test for every bug that was confirmed in the original project.
// They fail on the original code and must keep passing from now on.
const test = require("node:test");
const assert = require("node:assert");
const { getShared, makeMemoryStorage, FILLER, analyzeLocally, makeClause } = require("./helpers.js");

const createReport = getShared("createReport");
const input = { title: "Test", url: "", text: FILLER.repeat(2) };

// Answers every fetch() with the data we choose, and remembers what was sent.
function fakeFetch(answer) {
  const sent = [];
  globalThis.fetch = async (url, options) => {
    sent.push(JSON.parse(options.body));
    const body = typeof answer === "function" ? answer(sent.length) : answer;
    return new Response(JSON.stringify(body), { status: 200 });
  };
  return sent;
}

test("bug 1: one high finding must give a high level", () => {
  const report = createReport(input, [makeClause("high")], "local");
  assert.strictEqual(report.level, "high");
  assert.ok(report.score >= 67);
});

test("bug 1b: one medium finding must not give a low level", () => {
  assert.strictEqual(createReport(input, [makeClause("medium")], "local").level, "medium");
});

test("bug 2: good findings must not lower the score", () => {
  const good = [];
  for (let i = 0; i < 20; i++) good.push(makeClause("good", "Good point " + i));
  const alone = createReport(input, [makeClause("high")], "local");
  const together = createReport(input, [makeClause("high"), ...good], "local");
  assert.strictEqual(together.score, alone.score);
  assert.strictEqual(together.level, "high");
});

test("bug 3: no findings must not be called low risk", () => {
  const report = createReport(input, [], "local");
  assert.strictEqual(report.score, null);
  assert.notStrictEqual(report.level, "low");
  assert.strictEqual(report.analysisStatus, "no-known-risks");
});

test("bug 4: a sentence can hold a promise and a risk", async () => {
  const report = await analyzeLocally(FILLER + "We do not sell your account information, but we may sell your location data.");
  const titles = report.clauses.map((clause) => clause.title);
  assert.ok(titles.includes("They may sell your data"));
  assert.ok(titles.some((title) => title.includes("do not sell")));
});

test("bug 5: a foreign language must not be called low risk", async () => {
  const spanish = "Podemos vender su información personal a terceros y cambiar estos términos en cualquier momento sin previo aviso. ".repeat(4);
  const nepali = "हामी तपाईंको व्यक्तिगत जानकारी तेस्रो पक्षलाई बेच्न सक्छौं र यी सर्तहरू जुनसुकै बेला परिवर्तन गर्न सक्छौं। ".repeat(4);
  for (const text of [spanish, nepali]) {
    const report = await analyzeLocally(text);
    assert.strictEqual(report.analysisStatus, "unsupported-language");
    assert.strictEqual(report.score, null);
    assert.notStrictEqual(report.level, "low");
  }
});

test("bug 6: made-up quotes from the server never reach the report", async () => {
  fakeFetch({ clauses: [makeClause("high", "Invented", "We will take your house and your car.")] });
  const RemoteBackendProvider = getShared("RemoteBackendProvider");
  getShared("CONFIG").apiBaseUrl = "http://localhost:3000";
  const report = await new RemoteBackendProvider(makeMemoryStorage()).analyze({ ...input, consent: true });
  assert.strictEqual(report.clauses.length, 0);
  assert.notStrictEqual(report.level, "low");
});

test("bug 7: private parts of the address are never sent", async () => {
  const sent = fakeFetch({ clauses: [] });
  const RemoteBackendProvider = getShared("RemoteBackendProvider");
  getShared("CONFIG").apiBaseUrl = "http://localhost:3000";
  await new RemoteBackendProvider(makeMemoryStorage()).analyze({
    ...input, consent: true, url: "https://bob:secret1@example.com/reset/secret2abc?token=secret3#secret4"
  });
  assert.ok(!JSON.stringify(sent).includes("secret"));
});

test("bug 8: a long text must be read completely, or marked as partial", async () => {
  const sent = fakeFetch({ choices: [{ message: { content: '{"clauses":[]}' } }] });
  const ByokLlmProvider = getShared("ByokLlmProvider");
  const provider = new ByokLlmProvider(makeMemoryStorage(), { endpoint: "https://ai.example/v1", model: "m", apiKey: "k" });
  const text = FILLER.repeat(700) + "THE VERY LAST SENTENCE OF THE POLICY.";
  await provider.analyze({ title: "", url: "", text: text, consent: true });
  assert.ok(JSON.stringify(sent).includes("THE VERY LAST SENTENCE"));
});

test("bug 9: an unknown severity is refused, not turned into low", () => {
  const report = createReport(input, [makeClause("critical")], "backend");
  assert.strictEqual(report.clauses.length, 0);
  assert.strictEqual(report.analysisStatus, "partial");
});

test("bug 10: the same finding twice counts once", () => {
  const once = createReport(input, [makeClause("medium", "Same")], "local");
  const twice = createReport(input, [makeClause("medium", "Same"), makeClause("medium", "Same")], "local");
  assert.strictEqual(twice.clauses.length, 1);
  assert.strictEqual(twice.score, once.score);
});

test("bug 11: a saved report is only current when the text is the same", async () => {
  const provider = new (getShared("LocalHeuristicProvider"))(makeMemoryStorage());
  const oldText = FILLER + "We may sell your personal information.";
  const report = await getShared("runAnalysis")(provider, { title: "T", url: "https://a.example/terms", text: oldText });
  assert.strictEqual((await provider.findCurrent(oldText)).id, report.id);
  assert.strictEqual(await provider.findCurrent(oldText + " New rule."), null);
});

test("both online providers preserve a confirmed high risk even when AI calls it low", async () => {
  const text = FILLER + "We may sell your personal information.";
  const low = makeClause("low", "Just a small issue", "We may sell your personal information.");
  fakeFetch({ clauses: [low], analysis: {} });
  const Remote = getShared("RemoteBackendProvider");
  const remote = await new Remote(makeMemoryStorage()).analyze({ ...input, text, consent: true });
  assert.equal(remote.level, "high");
  fakeFetch({ choices: [{ message: { content: JSON.stringify({ clauses: [low] }) } }] });
  const Byok = getShared("ByokLlmProvider");
  const own = await new Byok(makeMemoryStorage(), { endpoint: "https://ai.example/v1", model: "m", apiKey: "k" }).analyze({ ...input, text, consent: true });
  assert.equal(own.level, "high");
});

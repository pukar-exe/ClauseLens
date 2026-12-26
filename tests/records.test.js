// Tests for shared/records.js (accounts, agreements, archives) and for old saved reports.
const test = require("node:test");
const assert = require("node:assert");
const { getShared, makeMemoryStorage, FILLER, makeClause } = require("./helpers.js");

const cleanFootprint = getShared("cleanFootprint");
const cleanAgreement = getShared("cleanAgreement");
const cleanSnapshot = getShared("cleanSnapshot");
const comparePolicies = getShared("comparePolicies");
const cleanUrl = getShared("cleanUrl");

test("an account never keeps passwords, codes or unknown fields", () => {
  const record = cleanFootprint({ domain: "https://Shop.example/register?x=1", password: "hunter2", otp: "771199", cookie: "abc" });
  assert.strictEqual(record.domain, "shop.example");
  assert.ok(!/hunter2|771199|abc/.test(JSON.stringify(record)));
});

test("missing dates stay empty and are not invented", () => {
  assert.strictEqual(cleanFootprint({ domain: "a.example" }).registeredAt, "");
  assert.strictEqual(cleanFootprint({ domain: "a.example", registeredAt: "nonsense" }).registeredAt, "");
  assert.strictEqual(cleanFootprint({ domain: "a.example" }).recordSource, "manual");
});

test("wrong values get a safe default or an error", () => {
  assert.throws(() => cleanFootprint({ domain: "" }), { code: "INVALID" });
  assert.throws(() => cleanFootprint({ domain: "a.example", email: "no email" }), { code: "INVALID" });
  assert.strictEqual(cleanFootprint({ domain: "a.example", accountStatus: "hacked" }).accountStatus, "unknown");
});

test("the three decisions are kept, and only the user can confirm one", () => {
  for (const decision of ["accepted", "declined", "unconfirmed"]) {
    assert.strictEqual(cleanAgreement({ domain: "a.example", decision: decision }).decision, decision);
  }
  assert.strictEqual(cleanAgreement({ domain: "a.example", decision: "accepted", recordSource: "observed" }).decision, "unconfirmed");
  assert.strictEqual(cleanAgreement({ domain: "a.example", decision: "yes" }).decision, "unconfirmed");
});

test("addresses lose private parts", () => {
  assert.strictEqual(cleanUrl("https://bob:pw@a.example/terms?token=1#x"), "https://a.example/terms");
  assert.strictEqual(cleanUrl("https://a.example/invite/8f3kq92mxz71pd0a/terms"), "https://a.example/invite/hidden/terms");
  assert.strictEqual(cleanUrl("https://a.example/u/sita@gmail.com"), "https://a.example/u/hidden");
  assert.strictEqual(cleanUrl("https://a.example/legal/terms-of-service-2026"), "https://a.example/legal/terms-of-service-2026");
  assert.strictEqual(cleanUrl("javascript:alert(1)"), "");
});

test("a snapshot gets its own SHA-256 fingerprint", async () => {
  const snapshot = await cleanSnapshot({ domain: "a.example", text: FILLER.repeat(2), hash: "fake" });
  const expected = require("node:crypto").createHash("sha256").update(FILLER.repeat(2).trim()).digest("hex");
  assert.strictEqual(snapshot.hash, expected);
});

test("comparing finds added, removed and changed sentences, and new risks", () => {
  const oldText = "Our terms are simple. We do not sell your personal information. We keep your data for 30 days after you leave us. Old rule about stickers and badges.";
  const newText = "Our terms are simple. We keep your data for 90 days after you leave us. Any dispute will be resolved by binding arbitration.";
  const changes = comparePolicies(oldText, newText);
  assert.strictEqual(changes.modified.length, 1);
  assert.strictEqual(changes.added.length, 1);
  assert.strictEqual(changes.removed.length, 2);
  assert.deepStrictEqual(changes.newRisks.map((clause) => clause.title), ["Disputes go to arbitration"]);
  assert.deepStrictEqual(changes.lostProtections.map((clause) => clause.title), ["They say they do not sell your data"]);
});

test("a new date, other spaces or capital letters are not a real change", () => {
  const changes = comparePolicies("Last updated: 1 May 2025. We respect your privacy, always.", "Last updated: 9 June 2026.  WE RESPECT your privacy always.");
  assert.strictEqual(changes.isSameText, false);
  assert.strictEqual(changes.hasMeaningfulChange, false);
});

test("reports saved by the old version get a correct score when they are opened", async () => {
  const storage = makeMemoryStorage();
  await storage.set("termsguard-history", [
    { schemaVersion: 1, id: "a", title: "Old", sourceUrl: "", textHash: "x", score: 26, level: "low", clauses: [makeClause("high")], notes: [], summary: "" },
    { schemaVersion: 1, id: "b", title: "Empty", sourceUrl: "", textHash: "y", score: 0, level: "low", clauses: [], notes: [], summary: "" }
  ]);
  const provider = new (getShared("LocalHeuristicProvider"))(storage);
  const [first, second] = await provider.getHistory();
  assert.strictEqual(first.level, "high");
  assert.strictEqual(second.score, null);
});

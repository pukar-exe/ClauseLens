// Tests for the local rules. Each line is: a sentence, what must be found, what must not.
// Titles are written in short: a finding matches if its title contains the words.
const test = require("node:test");
const assert = require("node:assert");
const { getShared, FILLER, analyzeLocally } = require("./helpers.js");

const findClauses = getShared("findClauses");

const SELL = "They may sell your data";
const NO_SELL = "do not sell";
const ARBITRATION = "Disputes go to arbitration";
const SHARED = "Your data is shared with other companies";

const EXAMPLES = [
  // Selling data
  ["We do not sell your account information, but we may sell your location data.", [SELL, NO_SELL], []],
  ["We do not sell your personal information.", [NO_SELL], [SELL]],
  ["We will never sell or rent your data.", [NO_SELL], [SELL]],
  ["If you do not opt out we may sell your personal information.", [SELL], [NO_SELL]],
  ["You can opt out of the sale of your personal information.", ["Unclear wording: they may sell", "opt out"], [SELL]],
  ["Do Not Sell My Personal Information", ["Unclear wording: they may sell"], [NO_SELL, SELL]],
  ["Your personal data may be sold to our partners.", [SELL], []],
  ["Under no circumstances will we sell your personal data.", [], [SELL]],
  ["We do not collect biometric data, nor do we sell your data.", [], [SELL, "fingerprint"]],
  ["We may sell our business, and your information may be part of it.", [], [SELL]],
  ["You may not sell any information from this website.", [], [SELL, NO_SELL]],
  ["We may or may not sell your personal data.", ["Unclear wording: they may sell"], [SELL, NO_SELL]],
  ["The United Nations Convention on the International Sale of Goods and the Uniform Computer Information Act do not apply.", [], ["sell"]],
  ["We do not sell the personal information of children under 16.", [], [NO_SELL]],

  // Sharing
  ["We may share your information with third parties.", [SHARED], []],
  ["We never share your notes with advertisers or other third parties.", [], ["shared"]],
  ["We do not share your data with third parties, except as described below.", ["Unclear wording: your data is shared"], [SHARED]],
  ["We do not share your data with third parties unless you give consent.", [], ["shared"]],
  ["You may share your information with third parties if you like.", [], ["shared"]],
  ["We disclose data to third parties when required by law.", ["Unclear wording: your data is shared"], [SHARED]],
  ["This licence does not, however, permit us to share your data with third parties.", [], [SHARED]],

  // Arbitration
  ["Any dispute will be resolved by binding individual arbitration.", [ARBITRATION], []],
  ["You agree that disputes will not be heard in court but by binding arbitration.", [ARBITRATION], []],
  ["Arbitration is a process where a neutral person listens to both sides.", [], ["arbitration"]],
  ["If both sides agree, a dispute may go to arbitration.", [], ["arbitration"]],
  ["We will never require you to use arbitration.", [], ["arbitration"]],
  ["Disputes may be settled through arbitration.", ["Unclear wording: disputes go to arbitration"], [ARBITRATION]],
  ["An individual has the possibility to invoke binding arbitration for complaints.", [], ["arbitration"]],
  ["You waive any right to take part in a class action.", ["group lawsuit"], []],
  ["This section does not waive your right to join a class action.", [], ["group lawsuit"]],

  // How long data is kept
  ["We may keep your data indefinitely.", ["kept for a long time"], []],
  ["We retain your information for as long as we consider useful.", ["kept for a long time"], []],
  ["We keep your data for as long as necessary to provide the service you asked for.", [], ["kept for a long time"]],
  ["We keep your data for as long as necessary.", ["Unclear wording: your data may be kept"], []],

  // Money
  ["Your plan will automatically renew each month until you cancel.", ["renews by itself"], []],
  ["Your plan will not automatically renew.", [], ["renews by itself"]],
  ["When your free trial ends, your card will be charged.", ["free trial"], []],
  ["You will not be charged when your free trial ends.", [], ["free trial"]],
  ["Additional fees may apply at checkout.", ["Extra fees"], []],
  ["All payments are non-refundable.", ["Refunds are limited"], []],
  ["If you are not satisfied we will refund your payment.", [], ["Refunds are limited"]],

  // Content and account
  ["You grant us a worldwide, perpetual, irrevocable license to use your content.", ["lasting licence"], ["You give them a licence"]],
  ["You grant us a limited license to show your content while you use the service.", ["You give them a licence"], ["lasting licence"]],
  ["We grant you a perpetual license to use the software.", [], ["licence"]],
  ["You hereby assign to us all rights in your submissions.", ["hand over ownership"], []],
  ["We may use your content for training machine learning models.", ["train AI"], []],
  ["We will not use your notes to train AI models.", [], ["train AI"]],
  ["We may terminate your account at any time, for any reason, without notice.", ["close your account"], []],
  ["You may terminate your account at any time for any reason.", [], ["close your account"]],
  ["You cannot delete your account once it is created.", ["Deleting your account"], ["You can delete"]],
  ["We reserve the right to delete content that breaks the rules.", [], ["You can delete"]],
  ["We may change these terms at any time without notice.", ["rules can change"], []],

  // Personal data
  ["We collect your name, email address and phone number.", ["collect personal information"], []],
  ["We collect your precise location.", ["exact location"], []],
  ["We do not collect your location.", [], ["location"]],
  ["We collect and store fingerprints and other biometric data.", ["fingerprint"], []],
  ["Cookies let us track your activity across other websites.", ["track you"], []]
];

for (const [sentence, expected, forbidden] of EXAMPLES) {
  test(sentence, () => {
    const titles = findClauses(sentence).map((clause) => clause.title);
    for (const words of expected) {
      assert.ok(titles.some((title) => title.includes(words)), `missing "${words}" in: ${titles.join(" | ")}`);
    }
    for (const words of forbidden) {
      assert.ok(!titles.some((title) => title.includes(words)), `wrong "${words}" in: ${titles.join(" | ")}`);
    }
  });
}

test("text with hidden or look-alike letters is still understood", async () => {
  const text = FILLER + "We may se\u200Bll your pers\u043Enal data."; // an invisible space and a Russian "o"
  const report = await analyzeLocally(text);
  assert.ok(report.clauses.some((clause) => clause.title === SELL));
  assert.ok(report.notes.some((note) => note.includes("look-alike")));
  assert.ok(text.includes(report.clauses[0].quotes[0]), "the quote must be the original text");
});

test("a sentence that a PDF broke over two lines is read as one", () => {
  const titles = findClauses("We may sell your\npersonal data to others.").map((clause) => clause.title);
  assert.ok(titles.includes(SELL));
});

test("the tough sample is high risk and the kind sample is not", async () => {
  const fs = require("fs");
  const path = require("path");
  const code = fs.readFileSync(path.join(__dirname, "../web/samples.js"), "utf8");
  const samples = new Function(code + "; return SAMPLES;")();
  const harsh = await analyzeLocally(samples.harsh.text);
  const kind = await analyzeLocally(samples.kind.text);
  assert.strictEqual(harsh.level, "high");
  assert.strictEqual(kind.level, "low");
  assert.strictEqual(kind.analysisStatus, "complete");
});

test("a normal text that is not a policy is never called low risk", async () => {
  const report = await analyzeLocally("The cat sat on the mat and looked at the birds in the garden. ".repeat(6));
  assert.strictEqual(report.analysisStatus, "incomplete");
  assert.strictEqual(report.score, null);
});

test("a huge text without any full stop is still fast", () => {
  const start = Date.now();
  findClauses("we may share and sell or keep the terms of data with you and ".repeat(16000)); // about 1 million characters
  assert.ok(Date.now() - start < 15000, `took ${Date.now() - start} ms`);
});

// The local engine reads the text sentence by sentence and compares each
// sentence with a list of rules. Nothing leaves the device.
//
// Each rule has:
//   find:    a pattern that means "this sentence says our topic happens"
//   maybe:   (optional) a pattern that is too vague to be sure
//   unsure:  (optional) if "find" matches but this matches too, we are not sure
//   unless:  (optional) a pattern that cancels the rule for this sentence
//   needs:   (optional) a pattern that must also be somewhere in the sentence
//   clearedBy: (optional) an unclear finding is dropped when this good point was found
//   byCompany: true when it only matters if the company does it, not the user
//   ignoreNot: true when a "not" belongs to the pattern, as in "not liable"
// In the patterns, [^.]{0,80} means "up to 80 characters that are not a full stop".

const RULES = [
  // ---------- High risk ----------
  {
    severity: "high", category: "Your data", title: "They may sell your data",
    plain: "The company can pass your personal information to others for money or something of value.",
    action: "Look for a “Do not sell my information” link or an opt-out setting.",
    find: /\b(sell|sells|selling|rent)\b[^.]{0,80}\b(information|data)\b|\b(information|data)\b[^.]{0,40}\b(be|is|are) sold\b/i,
    maybe: /\bdo not sell( or share)? my\b|\bsale of (your |certain )?personal (information|data)\b/i,
    clearedBy: "They say they do not sell your data",
    unless: /\b(sell|sale of|selling)\b[^.]{0,30}\b(business|company|assets|shares|stock)\b/i,
    byCompany: true
  },
  {
    severity: "high", category: "Your rights", title: "Disputes go to arbitration",
    plain: "You settle problems with a private arbitrator instead of a judge or jury.",
    action: "Check for an opt-out period. It is often about 30 days after you sign up.",
    find: /\b(binding|mandatory|compulsory)\b[^.]{0,60}\barbitrat|\b(disputes?|claims?|controvers\w+)\b[^.]{0,160}\b(must|shall|will|agree)\b[^.]{0,80}\barbitrat|\b(you|parties)\b[^.]{0,30}\bagree\b[^.]{0,80}\barbitrat/i,
    maybe: /\bmay\b[^.]{0,60}\barbitrat/i,
    unless: /\b(invoke|request|elect|option|possibility)\b[^.]{0,60}\barbitrat|\bnon-?binding|\bvoluntar(y|ily)\b|\barbitration is (optional|an? (process|method|way))|\bmay choose (to use )?arbitration|\bif (both|all) (sides|parties) (agree|choose)|\b(article|guide|page|section) (explains?|describes?|discusses)\b/i
  },
  {
    severity: "high", category: "Your rights", title: "You give up joining a group lawsuit",
    plain: "You can only bring a claim alone, even when many people have the same problem.",
    action: "See whether you can opt out in writing.",
    find: /\b(waiv\w+|give up|not|cannot|only)\b[^.]{0,160}\bclass[- ]?(action|wide|or representative|arbitration|proceeding|member)|\bclass[- ]action[^.]{0,30}\bwaive/i,
    unless: /\b(do|does|will) not\b[^.]{0,30}\b(waive|limit|give up|affect)/i,
    ignoreNot: true
  },
  {
    severity: "high", category: "Your content", title: "They keep a lasting licence to your content",
    plain: "What you upload stays yours, but the company can go on using it, possibly forever.",
    action: "Avoid uploading work you want to control or sell.",
    find: /\b(perpetual|irrevocable)\b[^.]{0,160}\blicen[cs]e|\blicen[cs]e\b[^.]{0,160}\b(perpetual|irrevocable)/i,
    unless: /\bgrants? you\b|\bgranted to you\b/i
  },
  {
    severity: "high", category: "Your content", title: "You hand over ownership of your content",
    plain: "The rights to what you create or send pass to the company, so it is no longer yours.",
    action: "Do not submit original work here unless you are happy to give it away.",
    find: /\byou (hereby |agree to |irrevocably )*(assign|transfer)\b[^.]{0,120}\b(rights?|ownership|title)\b[^.]{0,120}\b(content|submissions?|feedback|materials?|works?|ideas)\b|\bwe (will )?(own|become the owner of) (all |any )?[^.]{0,30}(content|submissions?|materials?) (that )?you\b/i
  },
  {
    severity: "high", category: "Your data", title: "They use face, voice or fingerprint data",
    plain: "Biometric data identifies your body. You cannot change it like a password if it leaks.",
    action: "Turn off face or voice features if you do not need them.",
    find: /\b(collect|use|store|process|capture|scan|analy[sz]e|record|share|obtain)\w*\b[^.]{0,120}(\bbiometric|\bface ?prints?|\bvoice ?prints?|\bfacial recognition|\bfingerprints?\b)|\bbiometric\b[^.]{0,60}\b(is|are|may be|will be) (collected|used|stored|shared|processed)/i,
    maybe: /\bbiometric (data|information|identifiers?)|\bfacial recognition/i,
    byCompany: true
  },

  // ---------- Medium risk ----------
  {
    severity: "medium", category: "Your account", title: "They can close your account suddenly",
    plain: "Your access can end without a clear reason or a warning.",
    action: "Keep your own copy of anything important.",
    find: /\b(terminate|suspend|disable|close)\b[^.]{0,140}(any reason|no reason|without (prior )?notice|sole discretion)|(sole discretion|without (prior )?notice|any reason)[^.]{0,80}\b(terminate|suspend|disable)\b/i,
    unless: /\beither (you|party|side)\b/i,
    byCompany: true
  },
  {
    severity: "medium", category: "Your account", title: "Deleting your account is limited",
    plain: "You may not be able to remove everything, or the company can say no.",
    action: "Ask what stays behind before you add anything private.",
    find: /\b(cannot|can't|may not|unable to|not be able to|not possible to|not always)\b[^.]{0,40}\b(delete|erase|close|remove)\b[^.]{0,40}\b(account|data|information|profile)\b|\b(refuse|deny|reject|decline)\b[^.]{0,40}\b(deletion|erasure|request to delete)/i,
    unsure: /\b(legally required|required by law|legal obligation)\b/i,
    unless: /\b(account|data|information)( \w+)? (of|belonging to) (others|another|other)/i,
    ignoreNot: true
  },
  {
    severity: "medium", category: "Money", title: "The subscription renews by itself",
    plain: "You keep being charged until you cancel.",
    action: "Set a reminder a few days before the renewal date.",
    find: /\bautomatic(ally)?[- ]+renew|\bauto-?renew|\brenew(s|ed|al)?\b[^.]{0,40}\bautomatic|\brecurring (charge|billing|payment|subscription)|\b(renews?|continues?|charged)\b[^.]{0,60}\b(until|unless) you cancel/i
  },
  {
    severity: "medium", category: "Money", title: "The free trial can turn into a charge",
    plain: "When the trial ends you may be billed, even if you did nothing.",
    action: "Write down the last trial day and cancel before it.",
    find: /\b(free|trial)\b[^.]{0,20}\b(trial|period)\b[^.]{0,160}\b(charged?|billed|convert|paid subscription|payment method)\b|\bcharge[^.]{0,80}\b(end of|after)\b[^.]{0,20}\btrial/i,
    unless: /\b(not|never) be (charged|billed)\b/i
  },
  {
    severity: "medium", category: "Money", title: "Extra fees can be added",
    plain: "The price you see first may not be everything you pay.",
    action: "Check the final total before you confirm a payment.",
    find: /\b(additional|extra|processing|service|convenience|late|administrative|cancellation|inactivity)\b[^.]{0,20}\b(fees?|charges?)\b[^.]{0,40}\b(may|will|apply|applies)\b|\b(may|will) (charge|add|impose)\b[^.]{0,40}\b(additional|extra|processing|service|convenience|late|administrative|cancellation|inactivity)\b[^.]{0,20}\b(fees?|charges?)/i
  },
  {
    severity: "medium", category: "Money", title: "Refunds are limited",
    plain: "You may not get money back, even if you stop using the service early.",
    action: "Try the free version first, or pay monthly.",
    find: /\bnon-?refundable|\bno refunds?\b|\b(not|cannot|never|won't|don't)\b (\w+ ){0,5}refunds?\b|\brefunds?\b[^.]{0,30}\b(sole discretion|not (be )?(provided|given|available|issued|offered))/i,
    unless: /\bnot (completely |fully )?(happy|satisfied)\b/i,
    ignoreNot: true
  },
  {
    severity: "medium", category: "Money", title: "Prices can change",
    plain: "The company can raise what you pay after you have joined.",
    action: "Check how you will be told, and whether you can cancel first.",
    find: /\b(change|increase|modify|adjust|raise)\b[^.]{0,50}\b(prices?|pricing|fees?)\b/i,
    byCompany: true
  },
  {
    severity: "medium", category: "Your data", title: "Your data is shared with other companies",
    plain: "Partners, advertisers or related companies can receive information about you.",
    action: "Look in the privacy settings for sharing or advertising choices.",
    find: /\b(share|shared|disclose|disclosed|transfer|transferred|provide)\b[^.]{0,120}\b(?<!\bfrom )(third[- ]part|partners|affiliates|advertis|data brokers)/i,
    needs: /\b(information|data|details)\b|\byour (\w+ )?(content|photos|messages|contacts|profile|activity|history)\b/i,
    unsure: /\b(required by law|court order|legal (process|obligation)|comply with (the |applicable )?laws?|aggregated|de-?identified|anonymi[sz]ed|at your direction|with your (consent|permission))\b/i,
    byCompany: true
  },
  {
    severity: "medium", category: "Your data", title: "They track you for advertising",
    plain: "Cookies or similar tools follow what you do so that ads can be aimed at you.",
    action: "Reject optional cookies and use your browser's tracking protection.",
    find: /\b(track|tracking|cookies|pixels|beacons)\b[^.]{0,140}(advertis|other (web)?sites|across)|\b(targeted|personali[sz]ed|interest-based|behaviou?ral) (ads?|advertis)/i
  },
  {
    severity: "medium", category: "Your data", title: "They collect your exact location",
    plain: "The service can know where you are, not only which city you are in.",
    action: "Set location access to “While using” or “Never” on your phone.",
    find: /\b(precise|exact|gps|real-time)\b[^.]{0,40}\blocation/i,
    maybe: /\b(collect|use|track|access|record|receive)\b[^.]{0,80}\blocation (data|information|services)|\b(collect|track|access|record)\b[^.]{0,30}\byour location/i
  },
  {
    severity: "medium", category: "Your content", title: "You give them a licence to use your content",
    plain: "The company may copy, show or change what you upload. How long this lasts depends on the wording.",
    action: "Check if the licence ends when you delete the content.",
    find: /\byou (also |hereby )?(grant|give)\b[^.]{0,160}\blicen[cs]e/i,
    unless: /\b(perpetual|irrevocable)\b/i
  },
  {
    severity: "medium", category: "Your content", title: "Your content may train AI",
    plain: "What you write or upload can be used to build machine learning systems.",
    action: "Look for a setting that turns off AI training.",
    find: /\btrain(ing)?\b[^.]{0,80}(machine[- ]learning|artificial intelligence|\bAI\b|\b(language )?models?\b)|\b(develop|improve|build)\b[^.]{0,60}(machine[- ]learning|artificial intelligence|\bAI (models?|systems?))/i
  },
  {
    severity: "medium", category: "Your rights", title: "You may have to pay their legal costs",
    plain: "“Indemnify” means you cover the company's losses if your use causes a claim against it.",
    action: "Take extra care if you use the service for business.",
    find: /\bindemnify\b/i,
    unless: /\bwe (will|shall|agree to)\b[^.]{0,40}\bindemnif\w+[^.]{0,20}\byou\b/i
  },
  {
    severity: "medium", category: "Your rights", title: "They limit what they owe you",
    plain: "If something goes wrong, the company pays little or nothing.",
    action: "Do not rely on this service alone for anything critical.",
    find: /\bnot (be )?(held )?(liable|responsible)\b|\b(total|aggregate|maximum) liability\b/i,
    unless: /\byou (are|will) not (be )?(held )?(liable|responsible)\b/i,
    ignoreNot: true
  },
  {
    severity: "medium", category: "Your data", title: "Your data may be kept for a long time",
    plain: "There is no clear date when your information is deleted.",
    action: "Ask for deletion when you close your account.",
    find: /\b(retain|keep|store)\b[^.]{0,100}(\bindefinitely|\bforever|\bas long as we (consider|choose|want|wish|like|see fit|deem)|\bno time limit|\beven after you (delete|close|cancel))/i,
    maybe: /\b(retain|keep|store)\b[^.]{0,100}\bas long as( it is| is)?( reasonably)? (necessary|needed|useful)\s*[.;]?$/i,
    byCompany: true
  },
  {
    severity: "medium", category: "Changes", title: "The rules can change at any time",
    plain: "The company can rewrite this agreement, and you may not be told directly.",
    action: "Save a copy of today's version.",
    find: /\b(change|modify|update|amend|revise)\b[^.]{0,80}\b(terms|policy|agreement)\b[^.]{0,120}(any time|without (prior )?notice|sole discretion)|(any time|without (prior )?notice)[^.]{0,60}\b(change|modify|update|amend|revise)\b[^.]{0,80}\b(terms|policy|agreement)\b/i,
    byCompany: true
  },

  // ---------- Low risk ----------
  {
    severity: "low", category: "Your data", title: "They collect personal information",
    plain: "The service keeps details about you. This is common, but it is good to know what they take.",
    action: "Give only the details that are really needed.",
    find: /\bwe\b[^.]{0,40}\b(collect|gather|record|obtain)\b[^.]{0,120}\b(personal|information|data|email|name|contact details)\b/i,
    byCompany: true
  },
  {
    severity: "low", category: "Changes", title: "Using it means you agree",
    plain: "If you keep using the service after a change, that counts as saying yes.",
    action: "Read update emails before you continue.",
    find: /\bcontinu(ed|ing|e)\b[^.]{0,40}\b(use|using|access)\b[^.]{0,120}(accept|agree|consent)/i
  },
  {
    severity: "low", category: "Your rights", title: "No promise that it works",
    plain: "The service comes “as is”, so the company does not guarantee quality or uptime.",
    action: "This is common. Keep backups.",
    find: /\bas[- ]is["”]?\s*(and|basis|,|\.)|\bdisclaim[^.]{0,40}warrant/i
  },
  {
    severity: "low", category: "Your rights", title: "A specific place's law applies",
    plain: "Disputes follow the law of a place the company chose, which may be far from you.",
    action: "Local consumer law may still protect you.",
    find: /\bgoverned by\b[^.]{0,60}\blaws?\b/i
  },

  // ---------- In your favour ----------
  {
    severity: "good", category: "Your data", title: "They say they do not sell your data",
    plain: "The company states that it does not sell the information named in this sentence.",
    action: "Check whether it still shares data in other ways.",
    find: /\b(not|never|\w+n't)\b(?![^.]{0,20}\bwe\b)[^.]{0,20}\b(sell|rent)\b[^.]{0,80}\b(information|data)\b/i,
    unless: /\bnot sell( or share)? my\b|\byou (may|must|will|shall|agree)( \w+)? not\b|\bmay or may not\b|\bnot (only|to sell)\b|\b(minors|children|under (the age of )?1[0-9])\b|\b(conventional|traditional) sense\b/i,
    ignoreNot: true
  },
  {
    severity: "good", category: "Your data", title: "You can delete your data",
    plain: "There is a way to have your information or account removed.",
    action: "",
    find: /\b(you (may|can)|(?<!reserves? the )right to)\b(?! not)[^.]{0,80}\b(delete|erase|erasure|deletion)\b/i
  },
  {
    severity: "good", category: "Your data", title: "You can take your data with you",
    plain: "You can download or export a copy of your information.",
    action: "",
    find: /\b(you (may|can)|(?<!reserves? the )right to)\b(?! not)[^.]{0,60}\b(download|export|port)\b[^.]{0,60}\b(data|information|content|notes|copy|files)\b/i
  },
  {
    severity: "good", category: "Changes", title: "They promise a warning first",
    plain: "You will be told before an important change happens.",
    action: "Make sure your email address is up to date.",
    find: /\b(notify|email|tell|inform) you\b[^.]{0,80}\bbefore\b|\bdays['’]?\s+(prior |advance |written )*notice\b/i,
    unless: /\b(not|without)\b/i
  },
  {
    severity: "good", category: "Your rights", title: "You can opt out of something",
    plain: "At least one of these practices can be switched off or refused.",
    action: "Read the original sentence to see how, and by when.",
    find: /\byou (may|can)\b(?! not)[^.]{0,60}\bopt[- ]out\b|\bright to opt[- ]out\b/i
  }
];

const LEGAL_WORDS = /\b(terms|agreement|privacy|policy|personal (data|information)|liab\w+|consent|cookies|governed|subscription|arbitration)\b/gi;

// ---------- Preparing the text ----------

// Letters from other alphabets that look exactly like English ones.
const LOOKALIKES = { "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x", "у": "y", "і": "i", "ѕ": "s", "ј": "j", "ԁ": "d", "ո": "n", "ο": "o", "α": "a", "ι": "i" };
const INVISIBLE_CHARACTERS = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;

function replaceLookalikes(word) {
  if (!/[a-z]/i.test(word)) return word; // a normal Russian or Greek word stays as it is
  let result = "";
  for (const letter of word) {
    result += LOOKALIKES[letter.toLowerCase()] || letter;
  }
  return result;
}

// A simpler copy of a sentence, used only for matching.
// The report always shows the original sentence.
function simplifyForMatching(sentence) {
  return sentence
    .normalize("NFKC") // turns unusual styles, such as fullwidth letters, into normal ones
    .replace(INVISIBLE_CHARACTERS, "")
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[‐‑–]/g, "-")
    .replace(/\S*[\u0370-\u058F]\S*/g, replaceLookalikes);
}

function hasDisguisedText(text) {
  const invisible = text.match(/[a-z][\u200B\u2060-\u2064\u202A-\u202E]+[a-z]/gi) || [];
  const mixedWords = text.match(/[a-z][\u0400-\u04FF]|[\u0400-\u04FF][a-z]/gi) || [];
  return invisible.length + mixedWords.length > 0;
}

// Copied PDFs often break a line in the middle of a sentence. This joins them again.
function joinBrokenLines(text) {
  return text.replace(/([a-z,])[ \t]*\r?\n[ \t]*(?=[a-z])/g, "$1 ");
}

// A "sentence" without any full stop could be endless and slow, so cut it.
function cutLongSentence(sentence) {
  const pieces = [];
  let rest = sentence;
  while (rest.length > 1500) {
    const space = rest.lastIndexOf(" ", 1500);
    const end = space > 1000 ? space : 1500;
    pieces.push(rest.slice(0, end));
    rest = rest.slice(end).trim();
  }
  pieces.push(rest);
  return pieces;
}

function splitIntoSentences(text) {
  const sentences = [];
  for (const line of joinBrokenLines(text).split(/\n+/)) {
    const cleanLine = line.replace(/\s+/g, " ").trim();
    // Split after . ! or ? when a new sentence seems to begin.
    const parts = cleanLine.split(/(?<=[.!?]["”)]?)\s+(?=[A-Z0-9("“])/);
    for (const part of parts) {
      if (part.length > 15) sentences.push(...cutLongSentence(part));
    }
  }
  return sentences;
}

// Legal sentences can be huge, so keep the part around the match.
function makeQuote(sentence, matchStart) {
  if (sentence.length <= 480) return sentence;
  let start = Math.max(0, matchStart - 120);
  if (start > 0) start = sentence.indexOf(" ", start) + 1;
  return sentence.slice(start, start + 480).trim();
}

// ---------- Understanding one sentence ----------

// Finds every place where a pattern starts, also when two matches overlap.
function findMatchPositions(pattern, sentence) {
  const positions = [];
  const repeating = new RegExp(pattern.source, pattern.flags + "g");
  let match = repeating.exec(sentence);
  while (match) {
    positions.push(match.index);
    repeating.lastIndex = match.index + 1;
    match = repeating.exec(sentence);
  }
  return positions;
}

// Gives the words that belong to the same thought, just before a position.
// "We do not sell X, but we may [sell Y]" gives " may ", so the "not" is ignored.
function getThoughtBefore(sentence, position) {
  const before = sentence.slice(0, position);
  // A new thought starts after ; or "but", and after "we", "you" or "they".
  // Exceptions: "nor do we", "under no circumstances will we", "require you to".
  const newThought = /;|\b(but|although|though|whereas)\b|(?<!\b(nor|time|circumstances|never) \w+ )\b(we|you|they)\b(?! to\b)/gi;
  let start = 0;
  for (const match of before.matchAll(newThought)) {
    start = match.index + match[0].length;
  }
  return before.slice(start);
}

function hasNegation(words) {
  const withoutFalseAlarms = words.replace(/\bnot (only|limited to|just)\b|\bwhether or not\b|\bno longer\b/gi, "");
  return /\b(not|never|no|nor|neither|cannot|\w+n't)\b/i.test(withoutFalseAlarms);
}

// "We never share X, except with partners" is not a clean promise.
// "...unless you agree" is fine, because then the user decides.
function hasException(sentence) {
  return /\b(except|unless|other than|apart from)\b(?![^.]{0,50}\b(consent|permission|agree|ask|opt[- ]in|request|direct|tell|choose)\b)/i.test(sentence);
}

// Decides what one match really means: "yes", "maybe" or "no".
function judgeMatch(rule, sentence, position) {
  const before = sentence.slice(Math.max(0, position - 80), position);
  if (rule.byCompany && /\byou (\w+ ){0,2}$/i.test(before)) return "no"; // the user does it
  if (rule.severity === "good") return hasException(sentence) && rule.ignoreNot ? "no" : "yes";
  if (/\bmay or may not \w*\s?$/i.test(before)) return "maybe";
  // A right to refuse something suggests that it happens, but does not prove it.
  if (/\bopt(ing)?[- ]out (of|from) [^.]{0,60}$/i.test(before)) return "maybe";
  if (/\b(you|residents|consumers) (have|has) the right to [^.]{0,60}$|\b(stop|cease) \W?$/i.test(before)) return "maybe";
  if (!rule.ignoreNot && hasNegation(getThoughtBefore(sentence, position))) {
    return hasException(sentence) ? "maybe" : "no";
  }
  if (rule.unsure && rule.unsure.test(sentence)) return "maybe";
  return "yes";
}

// Compares one sentence with one rule. Returns { answer, position }.
function checkSentence(rule, sentence) {
  let best = { answer: "no", position: 0 };
  if (rule.unless && rule.unless.test(sentence)) return best;
  if (rule.needs && !rule.needs.test(sentence)) return best;

  for (const position of findMatchPositions(rule.find, sentence)) {
    const answer = judgeMatch(rule, sentence, position);
    if (answer === "yes") return { answer: "yes", position: position };
    if (answer === "maybe") best = { answer: "maybe", position: position };
  }
  if (best.answer === "no" && rule.maybe) {
    for (const position of findMatchPositions(rule.maybe, sentence)) {
      const isDoNotSellLink = /\bdo not sell/i.test(sentence.slice(position, position + 12));
      if (isDoNotSellLink || judgeMatch(rule, sentence, position) !== "no") {
        best = { answer: "maybe", position: position };
      }
    }
  }
  return best;
}

// ---------- Checking the whole text ----------

const UNCLEAR_LABEL = "Unclear wording: ";

function makeUnclearTitle(rule) {
  return UNCLEAR_LABEL + rule.title.charAt(0).toLowerCase() + rule.title.slice(1);
}

// An unclear finding is shown one step lower, and says that it is unclear.
function makeLocalClause(rule, quotes, isSure) {
  const lowerSeverity = { high: "medium", medium: "low", low: "low" };
  return {
    severity: isSure ? rule.severity : lowerSeverity[rule.severity],
    category: rule.category,
    title: isSure ? rule.title : makeUnclearTitle(rule),
    plain: isSure ? rule.plain : "The text mentions this, but does not say clearly if or when it happens. If it does: " + rule.plain,
    action: isSure ? rule.action : "Read the original sentence, or ask the company what it means.",
    quotes: quotes
  };
}

function findClauses(text) {
  const sentences = splitIntoSentences(text);
  const simpleSentences = sentences.map(simplifyForMatching);
  const clauses = [];

  for (const rule of RULES) {
    const sureQuotes = [];
    const unsureQuotes = [];
    for (let i = 0; i < sentences.length && sureQuotes.length < 3; i++) {
      const result = checkSentence(rule, simpleSentences[i]);
      const quote = makeQuote(sentences[i], result.position);
      if (result.answer === "yes" && !sureQuotes.includes(quote)) sureQuotes.push(quote);
      if (result.answer === "maybe" && !unsureQuotes.includes(quote)) unsureQuotes.push(quote);
    }
    if (sureQuotes.length > 0) {
      clauses.push(makeLocalClause(rule, sureQuotes, true));
    } else if (unsureQuotes.length > 0 && rule.severity !== "good") {
      clauses.push(makeLocalClause(rule, unsureQuotes.slice(0, 3), false));
    }
  }
  return clauses.filter((clause) => !isCleared(clause, clauses));
}

// "Your right to opt out of sale" is unclear alone, but not next to "we never sell your data".
function isCleared(clause, clauses) {
  if (!clause.title.startsWith(UNCLEAR_LABEL)) return false;
  const rule = RULES.find((item) => makeUnclearTitle(item) === clause.title);
  return Boolean(rule.clearedBy) && clauses.some((item) => item.title === rule.clearedBy);
}

function looksLegal(text) {
  const matches = text.match(LEGAL_WORDS) || [];
  return matches.length >= 3;
}

// Real English is full of these small words. Other languages are not.
const ENGLISH_WORDS = /^(the|and|of|to|you|your|we|our|with|this|that|for|is|are|may|will|not|or|any|by|be|as|if)$/;

function looksEnglish(text) {
  const words = simplifyForMatching(text.slice(0, 50000)).toLowerCase().match(/\p{L}+/gu) || [];
  if (words.length === 0) return false;
  let englishCount = 0;
  for (const word of words) {
    if (ENGLISH_WORDS.test(word)) englishCount++;
  }
  return englishCount / words.length > 0.15;
}

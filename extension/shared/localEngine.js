// The local engine reads the text sentence by sentence and compares each
// sentence with a list of rules. Nothing leaves the device.
//
// Each rule has:
//   find:   a pattern that means "this sentence is about our topic"
//   unless: (optional) a pattern that cancels the match, such as "do not sell"
// In the patterns, [^.]{0,80} means "up to 80 characters that are not a full stop".

const RULES = [
  // ---------- High risk ----------
  {
    severity: "high", category: "Your data", title: "They may sell your data",
    plain: "The company can pass your personal information to others for money or something of value.",
    action: "Look for a “Do not sell my information” link or an opt-out setting.",
    find: /\b(sell|sells|selling|rent)\b[^.]{0,80}\b(information|data)\b/i,
    unless: /\b(not|never|don't|doesn't|won't)\b[^.]{0,30}\b(sell|rent)|opt[- ]out|right to/i
  },
  {
    severity: "high", category: "Your rights", title: "Disputes go to arbitration",
    plain: "You settle problems with a private arbitrator instead of a judge or jury.",
    action: "Check for an opt-out period. It is often about 30 days after you sign up.",
    find: /\barbitrat(ion|or|ors|ed)\b/i,
    unless: /\b(no|not|never)\b[^.]{0,30}\barbitrat/i
  },
  {
    severity: "high", category: "Your rights", title: "You give up joining a group lawsuit",
    plain: "You can only bring a claim alone, even when many people have the same problem.",
    action: "See whether you can opt out in writing.",
    find: /\bclass[- ]action|\bclass or representative/i,
    unless: /\b(do|does|will) not\b[^.]{0,30}(waive|limit|give up)/i
  },
  {
    severity: "high", category: "Your content", title: "They keep a lasting licence to your content",
    plain: "What you upload stays yours, but the company can go on using it, possibly forever.",
    action: "Avoid uploading work you want to control or sell.",
    find: /\b(perpetual|irrevocable)\b[^.]{0,160}\blicen[cs]e|\blicen[cs]e\b[^.]{0,160}\b(perpetual|irrevocable)/i
  },
  {
    severity: "high", category: "Your data", title: "They use face, voice or fingerprint data",
    plain: "Biometric data identifies your body. You cannot change it like a password if it leaks.",
    action: "Turn off face or voice features if you do not need them.",
    find: /\bbiometric|face ?prints?|voice ?prints?|facial recognition/i,
    unless: /\b(not|never|don't)\b[^.]{0,40}(biometric|face|voice)/i
  },

  // ---------- Medium risk ----------
  {
    severity: "medium", category: "Your account", title: "They can close your account suddenly",
    plain: "Your access can end without a clear reason or a warning.",
    action: "Keep your own copy of anything important.",
    find: /\b(terminate|suspend|disable)\b[^.]{0,140}(any reason|no reason|without (prior )?notice|sole discretion)|(sole discretion|without (prior )?notice)[^.]{0,80}\b(terminate|suspend|disable)\b/i
  },
  {
    severity: "medium", category: "Money", title: "The subscription renews by itself",
    plain: "You keep being charged until you cancel.",
    action: "Set a reminder a few days before the renewal date.",
    find: /\bautomatic(ally)?[- ]+renew|\bauto-?renew|\brenews? automatically/i,
    unless: /\b(not|never)\b[^.]{0,20}renew/i
  },
  {
    severity: "medium", category: "Money", title: "Refunds are limited",
    plain: "You may not get money back, even if you stop using the service early.",
    action: "Try the free version first, or pay monthly.",
    find: /\bnon-?refundable|\bno refunds?\b|\bnot\b[^.]{0,30}\brefunds?\b/i
  },
  {
    severity: "medium", category: "Money", title: "Prices can change",
    plain: "The company can raise what you pay after you have joined.",
    action: "Check how you will be told, and whether you can cancel first.",
    find: /\b(change|increase|modify|adjust)\b[^.]{0,50}\b(prices?|pricing|fees?)\b/i
  },
  {
    severity: "medium", category: "Your data", title: "Your data is shared with other companies",
    plain: "Partners, advertisers or related companies can receive information about you.",
    action: "Look in the privacy settings for sharing or advertising choices.",
    find: /\b(share|disclose|transfer)\b[^.]{0,120}(third[- ]part|partners|affiliates|advertis)/i,
    unless: /\b(not|never|don't|won't)\b[^.]{0,30}\b(share|disclose|transfer)/i
  },
  {
    severity: "medium", category: "Your data", title: "They track you for advertising",
    plain: "Cookies or similar tools follow what you do so that ads can be aimed at you.",
    action: "Reject optional cookies and use your browser's tracking protection.",
    find: /\b(track|cookies|pixels|beacons)\b[^.]{0,140}(advertis|other (web)?sites|across)/i,
    unless: /\b(not|never|no|don't)\b[^.]{0,40}(track|cookies|pixels|beacons|advertis)/i
  },
  {
    severity: "medium", category: "Your data", title: "They collect your exact location",
    plain: "The service can know where you are, not only which city you are in.",
    action: "Set location access to “While using” or “Never” on your phone.",
    find: /\b(precise|exact|gps)\b[^.]{0,40}\blocation/i,
    unless: /\b(not|never|don't)\b[^.]{0,40}location/i
  },
  {
    severity: "medium", category: "Your content", title: "Your content may train AI",
    plain: "What you write or upload can be used to build machine learning systems.",
    action: "Look for a setting that turns off AI training.",
    find: /\btrain(ing)?\b[^.]{0,80}(machine learning|artificial intelligence|\bAI\b|\bmodels?\b)/i,
    unless: /\b(not|never|don't)\b[^.]{0,60}\btrain/i
  },
  {
    severity: "medium", category: "Your rights", title: "You may have to pay their legal costs",
    plain: "“Indemnify” means you cover the company's losses if your use causes a claim against it.",
    action: "Take extra care if you use the service for business.",
    find: /\bindemnif/i
  },
  {
    severity: "medium", category: "Your rights", title: "They limit what they owe you",
    plain: "If something goes wrong, the company pays little or nothing.",
    action: "Do not rely on this service alone for anything critical.",
    find: /\bnot (be )?(held )?(liable|responsible)\b|\blimitation of liability\b|\b(total|aggregate|maximum) liability\b/i
  },
  {
    severity: "medium", category: "Your data", title: "Your data may be kept for a long time",
    plain: "There is no clear date when your information is deleted.",
    action: "Ask for deletion when you close your account.",
    find: /\b(retain|keep|store)\b[^.]{0,100}(indefinitely|as long as)/i
  },
  {
    severity: "medium", category: "Changes", title: "The rules can change at any time",
    plain: "The company can rewrite this agreement, and you may not be told directly.",
    action: "Save a copy of today's version.",
    find: /\b(change|modify|update|amend|revise)\b[^.]{0,80}\b(terms|policy|agreement)\b[^.]{0,120}(any time|without (prior )?notice|sole discretion)|(any time|without (prior )?notice)[^.]{0,60}\b(change|modify|update|amend|revise)\b[^.]{0,80}\b(terms|policy|agreement)\b/i
  },

  // ---------- Low risk ----------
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
    plain: "The company states that it does not sell your personal information.",
    action: "Check whether it still shares data in other ways.",
    find: /\b(not|never|don't|won't)\b[^.]{0,20}\b(sell|rent)\b[^.]{0,80}\b(information|data)\b/i
  },
  {
    severity: "good", category: "Your data", title: "You can delete your data",
    plain: "There is a way to have your information or account removed.",
    action: "",
    find: /\b(you (may|can)|right to)\b[^.]{0,80}\b(delete|erase|erasure|deletion)\b/i
  },
  {
    severity: "good", category: "Your data", title: "You can take your data with you",
    plain: "You can download or export a copy of your information.",
    action: "",
    find: /\b(you (may|can)|right to)\b[^.]{0,60}\b(download|export|port)\b/i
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
    find: /\byou (may|can)\b[^.]{0,60}\bopt[- ]out\b/i
  }
];

const LEGAL_WORDS = /\b(terms|agreement|privacy|policy|personal (data|information)|liab\w+|consent|cookies|governed|subscription|arbitration)\b/gi;

function splitIntoSentences(text) {
  const sentences = [];
  for (const line of text.split(/\n+/)) {
    const cleanLine = line.replace(/\s+/g, " ").trim();
    // Split after . ! or ? when a new sentence seems to begin.
    const parts = cleanLine.split(/(?<=[.!?]["”)]?)\s+(?=[A-Z0-9("“])/);
    sentences.push(...parts.filter((part) => part.length > 15));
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

function findClauses(text) {
  const sentences = splitIntoSentences(text);
  const clauses = [];

  for (const rule of RULES) {
    const quotes = [];
    for (const sentence of sentences) {
      const easySentence = sentence.replace(/’/g, "'"); // same length, simpler to match
      const match = rule.find.exec(easySentence);
      const isCancelled = rule.unless && rule.unless.test(easySentence);
      if (match && !isCancelled) quotes.push(makeQuote(sentence, match.index));
      if (quotes.length === 3) break;
    }
    if (quotes.length > 0) {
      clauses.push({
        severity: rule.severity, category: rule.category, title: rule.title,
        plain: rule.plain, action: rule.action, quotes: quotes
      });
    }
  }
  return clauses;
}

function looksLegal(text) {
  const matches = text.match(LEGAL_WORDS) || [];
  return matches.length >= 3;
}

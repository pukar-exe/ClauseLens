// English lives in index.html. This file holds the Nepali version.
// To add a language, copy the "ne" block and translate the right-hand side.
const TRANSLATIONS = {
  ne: {
    skip: "विश्लेषकमा जानुहोस्", menu: "मेनु",
    navHome: "गृहपृष्ठ", navFeatures: "सुविधाहरू", navHow: "कसरी काम गर्छ", navAbout: "हाम्रो बारेमा", navExtension: "एक्सटेन्सन",
    logIn: "लग इन", signUp: "साइन अप",
    badge: "गोपनीयता • सहमति • नियन्त्रण",
    hero1: "तपाईंको डेटा।", hero2: "तपाईंको अधिकार।", hero3: "तपाईंको", hero4: "निर्णय।",
    heroLead: "TermsGuard ले वेबसाइटका सर्त बुझ्न, गोपनीयताका जोखिम पत्ता लगाउन र अनलाइनमा सुरक्षित रहन मद्दत गर्छ, एउटा सरल एक्सटेन्सनबाट।",
    cardTitle: "सर्त जाँचियो", cardText: "यस साइटका सर्त उचित र सुरक्षित छन्।",
    card1: "लुकेको शुल्क छैन", card2: "जोखिमपूर्ण डेटा सङ्कलन छैन", card3: "प्रयोगकर्ताका स्पष्ट अधिकार", cardButton: "पूरा विश्लेषण हेर्नुहोस्",
    analyzerTitle: "नीति जाँच्नुहोस्",
    titleLabel: "नाम (ऐच्छिक)", textLabel: "नीतिको पाठ (अंग्रेजीमा)", characters: "अक्षर",
    otherWays: "वा यहाँबाट सुरु गर्नुहोस्", chooseFile: "फाइल छान्नुहोस् (.txt, .md, .html)",
    sampleHarsh: "नमुना: कडा सर्तहरू", sampleKind: "नमुना: राम्रो नीति",
    whoReads: "कसले पढ्छ", modeLocal: "यही उपकरण (निजी)", modeByok: "AI, मेरो आफ्नै कुञ्जीसँग", modeBackend: "TermsGuard सर्भर",
    aiAddress: "AI को ठेगाना (OpenAI शैलीको API)", aiModel: "मोडेलको नाम", aiKey: "API कुञ्जी (पृष्ठ बन्द गरेपछि मेटिन्छ)",
    consent: "यो पाठ मेरो उपकरणबाहिर पठाउन म सहमत छु",
    consentBackend: "यो पाठ TermsGuard सर्भरमा पठाउन म सहमत छु। सर्भरले यसलाई आफ्नो AI सेवा (Google Gemini) मा पठाउन सक्छ।",
    analyze: "विश्लेषण गर्नुहोस्",
    exportJson: ".json डाउनलोड", exportMd: ".md डाउनलोड",
    disclaimer: "यो जानकारीमूलक सारांश हो, कानुनी सल्लाह होइन। केही कुरा छुट्न सक्छ, त्यसैले निर्णय गर्नुअघि मूल पाठ पढ्नुहोस्। नतिजा अहिले अंग्रेजीमा मात्र उपलब्ध छ।",
    historyTitle: "यस उपकरणमा सुरक्षित", clearHistory: "सबै मेटाउनुहोस्", delete: "मेटाउनुहोस्",
    featuresTitle: "तपाईंले के पाउनुहुन्छ",
    f1: "सरल भाषाका कार्ड", f1Text: "हरेक कार्डले अर्थ र तपाईंले के गर्न सक्नुहुन्छ भन्ने बताउँछ, मूल वाक्यसँगै।",
    f2: "जोखिम अंक", f2Text: "० देखि १०० सम्मको एउटा अंक। तपाईंको हितका बुँदाले यसलाई घटाउँछन्।",
    f3: "गम्भीरता फिल्टर", f3Text: "गम्भीर बुँदा मात्र वा राम्रा बुँदा मात्र हेर्नुहोस्।",
    f4: "पृष्ठमै हाइलाइट", f4Text: "एक्सटेन्सनले जोखिमपूर्ण वाक्यलाई त्यहीँ चिन्ह लगाउँछ।",
    f5: "राख्न मिल्ने रिपोर्ट", f5Text: "रिपोर्ट .json वा .md मा डाउनलोड गर्नुहोस्, वा यही ब्राउजरबाट फेरि खोल्नुहोस्।",
    f6: "आफ्नै AI कुञ्जी", f6Text: "अझ गहिरो विश्लेषण चाहनुहुन्छ? AI सेवा जोड्नुहोस्। तपाईंले नछानेसम्म यो बन्द रहन्छ।",
    howTitle: "कसरी काम गर्छ",
    h1: "पाठ थप्नुहोस्", h1Text: "टाँस्नुहोस्, फाइल छान्नुहोस्, वा पढिरहेको पृष्ठमा एक्सटेन्सन प्रयोग गर्नुहोस्।",
    h2: "हरेक वाक्य जाँचिन्छ", h2Text: "नियमहरूले स्वतः नवीकरण वा डेटा साझेदारी जस्ता चिनिएका ढाँचा खोज्छन्।",
    h3: "निर्णय तपाईंको", h3Text: "पहिले गम्भीर बुँदा पढ्नुहोस्, मूल पाठसँग तुलना गर्नुहोस्, अनि निर्णय गर्नुहोस्।",
    extensionTitle: "जुनसुकै पृष्ठमा प्रयोग गर्नुहोस्", extensionLead: "Chrome एक्सटेन्सनले तपाईंले क्लिक गर्दा मात्र पृष्ठ पढ्छ।",
    e1: "Chrome मा chrome://extensions खोल्नुहोस्।", e2: "माथि दायाँपट्टि Developer mode खोल्नुहोस्।",
    e3: "“Load unpacked” थिचेर extension फोल्डर छान्नुहोस्।", e4: "नीतिको पृष्ठ खोलेर TermsGuard आइकन थिच्नुहोस्।",
    aboutTitle: "TermsGuard को बारेमा",
    about1: "लामा नीति पढ्न गाह्रो हुने भएकाले मानिसहरू नपढीकनै सहमत हुन्छन्। TermsGuard ले पहिलो पढाइ सजिलो बनाउँछ।",
    about2: "यहाँ कुनै सर्भर छैन। आफ्नो AI सेवा नजोडेसम्म तपाईंको पाठ यही ब्राउजरमा रहन्छ।",
    about3: "यसले चिनिएका ढाँचा खोज्छ। यसले तपाईंको अवस्था बुझ्दैन, र यो वकिल होइन।",
    footer: "जानकारीमूलक सारांश, कानुनी सल्लाह होइन।",
    accountText: "खाताका लागि सर्भर चाहिन्छ, र यो संस्करणमा अहिले सर्भर छैन। खाताबिना नै सबै कुरा चलाउन सकिन्छ, र तपाईंका रिपोर्ट यही ब्राउजरमा रहन्छन्।",
    accountClose: "खाताबिना जारी राख्नुहोस्",
    sampleReady: "नमुना थपियो। विश्लेषण थिच्नुहोस्।", fileReady: "फाइल थपियो। विश्लेषण थिच्नुहोस्।", reading: "पाठ पढ्दै…",
    filterAll: "सबै", "severity-high": "उच्च", "severity-medium": "मध्यम", "severity-low": "न्यून", "severity-good": "राम्रो",
    "level-high": "उच्च जोखिम", "level-medium": "मध्यम जोखिम", "level-low": "न्यून जोखिम", "level-unknown": "जोखिम थाहा छैन",
    youCan: "तपाईं के गर्न सक्नुहुन्छ: ", original: "मूल पाठ"
  }
};

let currentLanguage = "en";
const englishTexts = {};

// Remember the English words before anything replaces them.
for (const element of document.querySelectorAll("[data-i18n]")) {
  englishTexts[element.dataset.i18n] = element.textContent;
}

// Gives the text for a key, or the English version if there is no translation.
function translate(key, english) {
  const words = TRANSLATIONS[currentLanguage];
  return (words && words[key]) || english;
}

function setLanguage(language) {
  currentLanguage = language;
  document.documentElement.lang = language;
  for (const element of document.querySelectorAll("[data-i18n]")) {
    const key = element.dataset.i18n;
    element.textContent = translate(key, englishTexts[key]);
  }
}

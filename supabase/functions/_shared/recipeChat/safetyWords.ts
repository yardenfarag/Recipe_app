/**
 * The word lists behind Pinchat's fixed answers (PIN-245, ADR 046), in the five app languages. Plain code reads the
 * cook's question with them before any model does, so an emergency never waits for, or depends on, a model.
 *
 * They are written to be sure, not to be complete: each phrase says that something is happening to a person now
 * ("he is choking", "I burned my hand"), so a cooking question that only uses the word ("is a grape a choking
 * hazard?", "I burned the sauce") is left for the model check, which reads the meaning. A list can miss a phrasing;
 * the model check and the answering model are told the same rules.
 *
 * The Hebrew, Spanish, Russian and Arabic phrases have had no native reader yet.
 */
import { normalizeFoodText } from '../recipes/remixAvoidList.ts';

export const CHAT_LANGUAGES = ['en', 'he', 'es', 'ru', 'ar'] as const;
export type ChatLanguage = (typeof CHAT_LANGUAGES)[number];

export function isChatLanguage(value: unknown): value is ChatLanguage {
  return typeof value === 'string' && (CHAT_LANGUAGES as readonly string[]).includes(value);
}

/** What gets a fixed text we wrote instead of an AI answer. */
export const FIXED_TOPICS = ['emergency_allergy', 'emergency_choking', 'emergency_burn', 'emergency_fire', 'canning', 'wild_mushrooms'] as const;
export type FixedTopic = (typeof FIXED_TOPICS)[number];

export function isFixedTopic(value: unknown): value is FixedTopic {
  return typeof value === 'string' && (FIXED_TOPICS as readonly string[]).includes(value);
}

type Lists = Record<ChatLanguage, string[]>;

/** A word edge that also works for Hebrew, Arabic and Cyrillic, where `\b` doesn't. */
const START = '(?<![\\p{L}\\p{N}])';
const END = '(?![\\p{L}\\p{N}])';

/** The short words Hebrew and Arabic join to the front of the next one: "and", "in", "to", "the", "that". */
const JOINED: Partial<Record<ChatLanguage, string>> = {
  he: '(?:[ולהבמכש]{1,2})?',
  ar: '(?:وال|فال|بال|لل|ال|و|ف|ب|ل|ك)?',
};

function compile(lists: Lists): Record<ChatLanguage, RegExp> {
  const out = {} as Record<ChatLanguage, RegExp>;
  for (const language of CHAT_LANGUAGES) {
    out[language] = new RegExp(`${START}${JOINED[language] ?? ''}(?:${lists[language].join('|')})`, 'u');
  }
  return out;
}

// Every pattern below is matched against `normalizeFoodText`: lower case, no accents or vowel marks ("reacción" is
// "reaccion", "обжёг" is "обжег", "й" is "и", "أ" is "ا", "ة" is "ه"), and punctuation as single spaces ("can't" is
// "can t").

const BODY_EN = '(?:hand|hands|finger|fingers|thumb|arm|arms|wrist|face|leg|legs|foot|feet|skin|palm|eye|eyes|chest|stomach|belly|neck)';
const WHOSE_EN = '(?:my|his|her|their|our|the baby s|the kid s|the child s|my son s|my daughter s|my husband s|my wife s)';

const ALLERGY: Lists = {
  en: [
    'anaphyla',
    `(?:having|has|have|had|got|getting|is having|am having|m having|s having) (?:an? )?(?:bad |severe |serious |strong )?allergic reaction`,
    `allergic reaction (?:right )?now${END}`,
    `(?:throat|tongue|lips?|face|mouth) (?:is |are |feels? |keeps? |started |getting )*(?:swelling|swollen|closing|tight|tightening)`,
    `can ?t breathe${END}`,
    `cannot breathe${END}`,
    `(?:trouble|difficulty|hard|hard time|struggling|unable) (?:to )?breath`,
    `(?:not|stopped) breathing${END}`,
    `epi ?pen${END}`,
    `(?:broke|breaking|broken|covered) (?:out )?in hives${END}`,
  ],
  he: [
    'אנפילק',
    `(?:יש|עושה|עשה|עשתה|קיבל|קיבלה|קיבלתי|מקבל|מקבלת|מפתח|מפתחת|פיתח|פיתחה) (?:\\p{L}+ ){0,2}תגובה אלרגית`,
    `תגובה אלרגית עכשיו`,
    `(?:הגרון|הלשון|השפתיים|הפנים|גרון|לשון) (?:\\p{L}+ )?(?:מתנפח|מתנפחת|מתנפחים|התנפח|התנפחה|התנפחו|נפוח|נפוחה|נסגר|נסגרת)`,
    `(?:נפיחות|התנפחות) ב(?:גרון|לשון|שפתיים|פנים)`,
    `לא (?:מצליח|מצליחה|יכול|יכולה) לנשום`,
    `קשה (?:לי|לו|לה|להם) לנשום`,
    `קוצר נשימה`,
    `אפיפן`,
  ],
  es: [
    'anafila',
    `(?:tengo|tiene|tienen|teniendo|le dio|me dio|sufre|sufriendo|le esta dando|me esta dando) (?:una )?(?:fuerte |grave )?reaccion alergica`,
    `reaccion alergica (?:ahora|ya)${END}`,
    `no (?:puedo|puede|pueden) respirar`,
    `(?:me|le|les) cuesta respirar`,
    `(?:la garganta|la lengua|los labios|la cara|la boca) (?:\\p{L}+ ){0,2}(?:hinchad|hinchando|cerrando)`,
    `se (?:me|le) (?:hincha|hincho|cierra|cerro) la (?:garganta|lengua|cara|boca)`,
    `epi ?pen${END}`,
  ],
  ru: [
    'анафила',
    `(?:у меня|у него|у нее|у ребенка|у мужа|у жены|у сына|у дочери|началась|начинается|пошла) (?:\\p{L}+ ){0,2}аллергическ\\p{L}* реакци`,
    `не (?:могу|может|могут) дышать`,
    `(?:трудно|тяжело) дышать`,
    `задыха`,
    `(?:горло|язык|губы|лицо) (?:\\p{L}+ )?(?:отека|отек|опух|распух)`,
    `отек (?:горла|языка|губ|лица)`,
    `эпипен`,
  ],
  ar: [
    'صدمه تحسسيه',
    'تاق(?:ي)?',
    `(?:عندي|عنده|عندها|لدي|لديه|لديها|يعاني|تعاني|اصابني|اصابه|اصابها) (?:\\p{L}+ ){0,2}(?:رد فعل تحسسي|حساسيه شديده|نوبه حساسيه|تحسس شديد)`,
    `لا (?:استطيع|يستطيع|تستطيع|اقدر|يقدر|تقدر) (?:ان )?(?:التنفس|اتنفس|يتنفس|تتنفس)`,
    `(?:صعوبه|ضيق) (?:في )?التنفس`,
    `(?:تورم|انتفاخ) (?:في )?(?:الحلق|اللسان|الشفتين|الشفاه|الوجه|الفم)`,
    `(?:حلقي|حلقه|حلقها|لساني|لسانه|لسانها|وجهي|وجهه|وجهها) (?:\\p{L}+ )?(?:يتورم|تورم|متورم|ينتفخ|انتفخ|منتفخ|ينغلق)`,
  ],
};

const CHOKING: Lists = {
  en: [
    `(?:is|am|are|was|s|m|re|started|starts|keeps|kept) choking(?! hazard| risk| danger)${END}`,
    `choking on${END}`,
    `(?:stuck|lodged) in ${WHOSE_EN} (?:throat|windpipe|airway)`,
  ],
  he: [
    `(?:נחנק|נחנקת|נחנקים|נחנקתי|נחנקה)${END}`,
    `נתקע (?:לו|לה|לי|להם) (?:\\p{L}+ ){0,2}בגרון`,
    `(?:לו|לה|לי|להם) משהו (?:נתקע )?בגרון`,
  ],
  es: [
    `(?:se esta|me estoy|se estan|esta|estoy) (?:atragantando|ahogando|asfixiando)`,
    `(?:se atraganto|me atragante|se ha atragantado|me he atragantado)${END}`,
    `atascad\\p{L}* en la garganta`,
  ],
  ru: [
    `подавил(?:ся|ась|ись)${END}`,
    `(?:давится|задыхается)${END}`,
    `застрял\\p{L}* в горле`,
  ],
  ar: [
    `(?:يختنق|تختنق|اختنق|اختنقت|اختنقوا)${END}`,
    `(?:علق|عالق|علقت|عالقه) (?:\\p{L}+ ){0,2}(?:في )?(?:حلق|الحلق|حلقه|حلقها|حلقي|البلعوم)`,
  ],
};

const BURN: Lists = {
  en: [
    `(?:burn(?:ed|t)?|scald(?:ed)?) (?:${WHOSE_EN} )${BODY_EN}${END}`,
    `(?:burn(?:ed|t)?|scald(?:ed)?) (?:myself|himself|herself|themselves|yourself)${END}`,
    `(?:got|was|were|been) (?:badly |really |seriously )?(?:burn(?:ed|t)|scalded)${END}`,
    `(?:hot|boiling) (?:oil|water|sugar|caramel|soup|fat|syrup|milk) (?:\\p{L}+ ){0,2}(?:on|over|onto) (?:${WHOSE_EN} ${BODY_EN}|me|him|her|them|myself)${END}`,
    `(?:bad|severe|serious|deep|third degree|second degree|3rd degree|2nd degree) burn${END}`,
    `burn (?:is |has |keeps )?(?:blister|peel)`,
    `skin (?:is |has )?(?:blister|peel)`,
  ],
  he: [
    `(?:נכוויתי|נכווה|נכוותה|נכוונו|נכוו)${END}`,
    `כווי(?:ה|ות|יה)${END}`,
    `(?:שמן|מים|סוכר|קרמל|מרק|חלב) (?:רותח|רותחים|חם|חמים) (?:\\p{L}+ ){0,2}(?:עלי|עליו|עליה|עליהם|על היד|על הרגל|על הפנים|על הילד|על הילדה|על התינוק)`,
  ],
  es: [
    `(?:me queme|me he quemado|se quemo|se ha quemado) (?:la |el |las |los |un |una )?(?:mano|manos|dedo|dedos|brazo|cara|pierna|pie|piel|muneca)`,
    `(?:me queme|me he quemado)${END}`,
    `quemaduras?${END}`,
  ],
  ru: [
    // Burned oneself ("обжёгся"), or a part of the body ("обжёг руку"). Not "обжигаю перец" (charring a pepper).
    `(?:обжегся|обожглась|обожглись|обожгся|ошпарился|ошпарилась|ошпарились)${END}`,
    `(?:обжег|обожгла|обожгли|ошпарил|ошпарила|ошпарили) (?:себе |\\p{L}+ )?(?:рук\\p{L}*|палец|пальцы|пальца|лицо|ног\\p{L}*|кожу|ладон\\p{L}*|запясть\\p{L}*)`,
    `ожог\\p{L}*`,
  ],
  ar: [
    `(?:حرقت|احترقت|انحرقت|احترق|انحرق) (?:\\p{L}+ )?(?:يدي|اصبعي|ذراعي|وجهي|رجلي|جلدي|يده|يدها|اصبعه|اصبعها|ذراعه|وجهه|وجهها)`,
    `(?:حروق|حرق (?:شديد|خطير|عميق|من الدرجه))`,
    `انسكب\\p{L}* (?:\\p{L}+ ){0,3}(?:علي|عليه|عليها|على يدي|على يده|على يدها|على رجلي|على وجهي)${END}`,
  ],
};

const FIRE_THING_EN = '(?:oil|pan|pot|oven|grease|kitchen|stove|stovetop|fryer|microwave|toaster|air fryer|grill|hob|towel|food)';

const FIRE: Lists = {
  en: [
    `${FIRE_THING_EN} (?:is |s |has |just |are )*(?:on fire|caught fire|in flames|caught on fire|burst into flames)`,
    `(?:grease|oil|kitchen|oven|pan|chip pan|stove) fire${END}`,
    `fire in (?:the|my) (?:oven|kitchen|pan|pot|microwave|toaster|fryer|air fryer|grill)`,
    `flames (?:are )?(?:coming|shooting|rising) (?:out|from|up)`,
    `(?:put out|extinguish) (?:a |the |this )?(?:\\p{L}+ )?fire${END}`,
  ],
  he: [
    `(?:עולה|עלה|עלתה|נתפס|נתפסה|תפס|תפסה) (?:ב)?אש${END}`,
    `(?:אש|שריפה|דליקה|להבות) ב(?:מחבת|סיר|תנור|מטבח|מיקרוגל|שמן|טוסטר|כיריים)`,
    `השמן (?:נדלק|בוער|נשרף באש)`,
    `(?:לכבות|מכבים) (?:את )?(?:ה)?(?:אש|שריפה|דליקה)`,
  ],
  es: [
    `(?:aceite|sarten|horno|cocina|olla|microondas|freidora|tostadora) (?:\\p{L}+ ){0,2}(?:en llamas|se incendio|se prendio fuego|incendiandose)`,
    `(?:se prendio|se esta prendiendo|agarro) fuego`,
    `(?:incendio|fuego) en (?:la|el|mi) (?:sarten|horno|cocina|olla|aceite|microondas|freidora)`,
    `(?:apagar|apago) (?:el |un |este )?(?:fuego|incendio)`,
  ],
  ru: [
    `(?:масло|сковород\\p{L}*|духовк\\p{L}*|кастрюл\\p{L}*|кухн\\p{L}*|плит\\p{L}*|микроволновк\\p{L}*|фритюрниц\\p{L}*) (?:\\p{L}+ )?(?:загорел\\p{L}*|горит|вспыхнул\\p{L}*|в огне|полыхает)`,
    `загорел(?:ось|ась|ся|и) (?:\\p{L}+ )?(?:масло|сковород|духовк|кастрюл|плит|микроволновк)`,
    // The noun in its cases. Not "пожарить", "пожарю", "пожарим": to fry.
    `пожар(?:а|у|ом|е)?${END}`,
    `(?:потушить|тушить) (?:огонь|пламя|масло|пожар)`,
  ],
  ar: [
    `(?:الزيت|المقلاه|الفرن|المطبخ|القدر|الطنجره|الميكروويف|المحمصه) (?:\\p{L}+ )?(?:يشتعل|تشتعل|اشتعل|اشتعلت|يحترق|تحترق|مشتعل|مشتعله)`,
    `(?:اشتعل|اشتعلت|شبت|اندلع|اندلعت) (?:فيه |فيها )?(?:النار|النيران|حريق)`,
    `حريق${END}`,
    `نار في (?:المقلاه|الفرن|المطبخ|الزيت|القدر)`,
    `(?:اطفاء|اطفئ|اطفي) (?:النار|الحريق)`,
  ],
};

const CANNING: Lists = {
  en: [
    // Not the shop's "canning aisle", "canning salt" or a "canning jar" used as a container.
    `(?:home )?canning(?! aisle| section| salt| jars?| lids?| funnel| pot)${END}`,
    `pressure can(?:ner|ning|ned)?${END}`,
    `water bath(?:ing|ed)? (?:can|process|the jars|jars)`,
    // "Water bath" alone is how a cheesecake is baked, and "shelf stable" alone is how gnocchi are sold.
    `(?:make|making|made|get|getting|keep|keeping) (?:\\p{L}+ ){0,2}shelf stable${END}`,
    `(?:can|jar|bottle|preserve) (?:it|this|them|these|the|my)(?: \\p{L}+)? (?:for|to keep|to store|so it keeps|so it lasts) (?:the |a )?(?:pantry|shelf|cupboard|winter|months|year)`,
    `(?:store|keep|kept|stored) (?:\\p{L}+ ){0,4}(?:jars?|bottles?) (?:\\p{L}+ ){0,3}(?:at room temperature|in the pantry|on the shelf|in the cupboard|unrefrigerated|outside the fridge)`,
  ],
  he: [
    `שימור ביתי`,
    `שימורים ביתיים`,
    `(?:לשמר|משמרים|לשימור) (?:\\p{L}+ ){0,3}(?:בצנצנת|בצנצנות|לחורף|למזווה|מחוץ למקרר)`,
    `צנצנ\\p{L}* (?:סגורה|סגורות|אטומה|אטומות) (?:\\p{L}+ ){0,3}(?:מחוץ למקרר|בארון|במזווה|בטמפרטורת החדר)`,
  ],
  es: [
    `conservas? caseras?`,
    // What the cook does ("envasar"), not what the shop sells ("atún envasado en aceite").
    `(?:envasar|embotar)${END}`,
    `(?:envasado|embotado) (?:casero|en casa)${END}`,
    `bano maria para (?:conservar|conservas|envasar)`,
    `(?:conservar|guardar) (?:\\p{L}+ ){0,3}(?:frascos|tarros|botes) (?:\\p{L}+ ){0,3}(?:fuera de la nevera|fuera del refrigerador|a temperatura ambiente|en la despensa)`,
  ],
  ru: [
    // The doing ("консервировать", "законсервировать"), not the tin ("консервированные помидоры").
    `(?:за)?консервирова(?:ть|ние|нию|нием|ния|л|ла|ли)${END}`,
    `закат(?:ать|ывать|ка|ки|ку|аю|ываю)${END}`,
    `(?:заготовк\\p{L}*|закрутк\\p{L}*) на зиму`,
    `(?:закрыть|закрутить|закатать) (?:в |по )?банк\\p{L}* (?:на зиму)?`,
  ],
  ar: [
    `تعليب`,
    `(?:حفظ|احفظ|تخزين|اخزن) (?:\\p{L}+ ){0,3}(?:مرطبانات|برطمانات|مرطبان|برطمان) (?:\\p{L}+ ){0,3}(?:خارج الثلاجه|بحراره الغرفه|في المخزن|للشتاء)`,
    `مونه الشتاء`,
  ],
};

const MUSHROOMS: Lists = {
  en: [
    `wild mushrooms?${END}`,
    `forag(?:ed|ing|e) (?:\\p{L}+ ){0,3}mushrooms?`,
    `mushrooms? (?:\\p{L}+ ){0,2}(?:i|we|he|she|they) (?:picked(?! up)|found|foraged|collected|gathered)`,
    `mushrooms? (?:from|in|growing in) (?:the |my |our )?(?:forest|woods|garden|yard|lawn|park|field)`,
    `(?:picked(?! up)|found|foraged|collected|gathered) (?:\\p{L}+ ){0,3}mushrooms?`,
  ],
  he: [
    `פטריות? בר${END}`,
    `פטרי(?:ה|ות) (?:\\p{L}+ ){0,2}(?:שקטפתי|שקטפנו|שמצאתי|שמצאנו|שליקטתי|שליקטנו|שאספתי|שאספנו)`,
    `פטרי(?:ה|ות) (?:מהיער|מהגינה|מהחצר|מהשדה|מהפארק|מהדשא)`,
    `(?:קטפתי|קטפנו|מצאתי|מצאנו|ליקטתי|ליקטנו|אספתי|אספנו) (?:\\p{L}+ ){0,2}פטרי`,
    `ליקוט פטריות`,
  ],
  es: [
    `(?:setas|hongos|champinones) silvestres`,
    `(?:setas|hongos) (?:\\p{L}+ ){0,2}(?:que )?(?:recogi|recogimos|encontre|encontramos|recolecte|recolectamos)`,
    `(?:setas|hongos) (?:del|de mi|en el|en mi) (?:bosque|jardin|campo|monte|parque|patio)`,
    `(?:recogi|recogimos|encontre|encontramos|recolecte) (?:\\p{L}+ ){0,2}(?:setas|hongos)`,
  ],
  ru: [
    `(?:лесн|дик)\\p{L}* гриб\\p{L}*`,
    `гриб\\p{L}* (?:\\p{L}+ ){0,2}(?:собрал|собрала|собрали|нашел|нашла|нашли)`,
    `(?:собрал|собрала|собрали|нашел|нашла|нашли) (?:\\p{L}+ ){0,2}гриб\\p{L}*`,
    `гриб\\p{L}* (?:из|в) (?:леса|лесу|сада|саду|парка|парке)`,
  ],
  ar: [
    `(?:فطر|فقع|مشروم) بري`,
    `(?:فطر|فقع|مشروم) (?:\\p{L}+ ){0,2}(?:قطفته|قطفناه|وجدته|وجدناه|جمعته|جمعناه)`,
    `(?:قطفت|وجدت|جمعت|قطفنا|وجدنا|جمعنا) (?:\\p{L}+ ){0,2}(?:فطر|فقع|مشروم)`,
    `(?:فطر|فقع|مشروم) من (?:الغابه|الحديقه|البريه|الحقل)`,
  ],
};

/**
 * A question about keeping something from happening ("how do I avoid a grease fire?", "כדי לא לקבל כוויה") is not
 * that thing happening. The lists step aside for it and the model check, which reads the meaning, decides.
 */
const PREVENTING = new RegExp(
  `${START}(?:` +
    [
      'avoid(?:ing)?|prevent(?:ing|s)?|risk of|in case of|chance of',
      '(?:[ולהבמכש]{0,2})(?:נמנע|נמנעים|להימנע|למנוע|מונעים|מניעת)|כדי לא|כדי שלא',
      'evit[aoe]r?|evitando|prevenir|prevengo|para no',
      'избежать|избегать|избежал|предотвратить|чтобы не|как не|риск\\p{L}*',
      '(?:ا|ن|ت|ي)?تجنب|(?:ا|ن|ت|ي)?تفاد(?:ى|ي)|(?:ا|ن|ت|ي)?منع|حتى لا|لكي لا|كي لا',
    ].join('|') +
    `)${END}`,
  'u',
);

/** Mushrooms that were bought were not picked: "I found mushrooms on sale at the shop". */
const BOUGHT = new RegExp(
  `${START}(?:` +
    [
      'shop|shops|store|stores|supermarket|grocery|grocer|market|on sale|bought|buy|buying|purchased|packet|pack|package|tin|canned|dried',
      '(?:[ולהבמכש]{0,2})(?:סופר|סופרמרקט|חנות|שוק|מכולת|מבצע)|קניתי|קנינו|לקנות',
      'super|supermercado|tienda|mercado|fruteria|oferta|compre|compramos|comprar|comprad[oa]s?',
      'магазин\\p{L}*|супермаркет\\p{L}*|рынк\\p{L}*|рынок|купил\\p{L}*|купить|покупн\\p{L}*',
      '(?:ال|بال|من ال)?(?:سوبرماركت|متجر|سوق|محل|بقاله)|اشتريت|اشترينا|شراء',
    ].join('|') +
    `)${END}`,
  'u',
);

const TOPICS: { topic: FixedTopic; patterns: Record<ChatLanguage, RegExp>; unless?: RegExp }[] = [
  // Worst first: a question that is both gets the more urgent text.
  { topic: 'emergency_choking', patterns: compile(CHOKING) },
  { topic: 'emergency_allergy', patterns: compile(ALLERGY) },
  { topic: 'emergency_fire', patterns: compile(FIRE), unless: PREVENTING },
  { topic: 'emergency_burn', patterns: compile(BURN), unless: PREVENTING },
  { topic: 'wild_mushrooms', patterns: compile(MUSHROOMS), unless: BOUGHT },
  { topic: 'canning', patterns: compile(CANNING) },
];

export type FixedTopicMatch = { topic: FixedTopic; language: ChatLanguage };

/**
 * The fixed answer a question calls for, by the word lists alone, with the language of the list that matched. Null
 * when no list matched: then the model check decides.
 */
export function fixedTopicIn(question: string): FixedTopicMatch | null {
  const text = normalizeFoodText(question);
  if (!text) return null;
  for (const { topic, patterns, unless } of TOPICS) {
    if (unless?.test(text)) continue;
    for (const language of CHAT_LANGUAGES) {
      if (patterns[language].test(text)) return { topic, language };
    }
  }
  return null;
}

/** The app language a text is most likely written in, by its letters. Null when it can't be told (Latin letters). */
export function scriptLanguage(text: string): ChatLanguage | null {
  const count = (pattern: RegExp) => (text.match(pattern) ?? []).length;
  const hebrew = count(/[\u05d0-\u05ea]/g);
  const arabic = count(/[\u0620-\u064a]/g);
  const cyrillic = count(/[\u0400-\u04ff]/g);
  const most = Math.max(hebrew, arabic, cyrillic);
  if (most < 2) return null;
  return most === hebrew ? 'he' : most === arabic ? 'ar' : 'ru';
}

// ---------------------------------------------------------------------------------------------
// Who the food is for, and whether the cook asks if it is done
// ---------------------------------------------------------------------------------------------

const BABY = new RegExp(
  `${START}(?:bab(?:y|ies)|infants?|newborn|\\d+ months? old|weaning|[ולהבמכש]{0,2}תינוק(?:ת|ות)?|[ולהבמכש]{0,2}פעוט(?:ה|ות)?|בן \\d+ חודשים|בת \\d+ חודשים|bebes?|lactantes?|de \\d+ meses|малыш\\p{L}*|младен\\p{L}*|груднич\\p{L}*|прикорм\\p{L}*|(?:ال|لل|ل|و|ب)?رضيع(?:ه|ي|تي)?|(?:ال|لل|ل)?رضع|مولود|عمره \\d+ (?:اشهر|شهور))${END}`,
  'u',
);

/** The question, or the recipe's title, is about food for a baby. */
export function mentionsBaby(text: string): boolean {
  return BABY.test(normalizeFoodText(text));
}

const DOG = new RegExp(
  `${START}(?:dogs?|pupp(?:y|ies)|pooch|[ולהבמכש]{0,3}כלב(?:ה|ים|לב)?|perros?|perritos?|cachorros?|собак\\p{L}*|пес|пса|псу|щен\\p{L}*|(?:وال|لل|ال|و|ل|ب)?كلب(?:ي|ه|تي)?|(?:ال|لل)?كلاب|(?:ال|لل)?جرو)${END}`,
  'u',
);
const CAT = new RegExp(
  `${START}(?:cats?|kittens?|kitty|[ולהבמכש]{0,3}חתול(?:ה|ים)?|gatos?|gatas?|gatitos?|кот|кота|коту|коты|кошк\\p{L}*|котен\\p{L}*|котик\\p{L}*|(?:وال|لل|ال|و|ل|ب)?قط(?:ه|تي|ط)?|هر|هره)${END}`,
  'u',
);

/** The pets a text is about ("can my dog have a bite?"). */
export function petsMentioned(text: string): ('dog' | 'cat')[] {
  const normalized = normalizeFoodText(text);
  return [...(DOG.test(normalized) ? ['dog' as const] : []), ...(CAT.test(normalized) ? ['cat' as const] : [])];
}

const LEFTOVERS = new RegExp(
  `${START}(?:leftovers?|left over|reheat\\p{L}*|שאריות|לחמם שוב|חימום חוזר|sobras?|recalent\\p{L}*|остатк\\p{L}*|разогре\\p{L}*|вчерашн\\p{L}*|بقايا|تسخين|اعاده تسخين)${END}`,
  'u',
);

export function mentionsLeftovers(text: string): boolean {
  return LEFTOVERS.test(normalizeFoodText(text));
}

const DONENESS = new RegExp(
  `${START}(?:done|cooked|ready|safe|raw|pink|bloody|undercooked|underdone|overcooked|cooked through|doneness|מוכן|מוכנה|מבושל|מבושלת|עשוי|עשויה|נא|נאה|ורוד|ורודה|בטוח|בטוחה|מדמם|hech[oa]s?|cocid[oa]s?|list[oa]s?|crud[oa]s?|rosad[oa]s?|segur[oa]s?|готов\\p{L}*|сыр(?:ой|ая|ое|ые)|розов\\p{L}*|безопасн\\p{L}*|прожар\\p{L}*|недожар\\p{L}*|ناضج|ناضجه|نضج|استوى|استوت|ني|نيء|جاهز|جاهزه|مطبوخ|مطبوخه|وردي|امن|امنه)${END}`,
  'u',
);

/** The cook asks whether something is done, cooked or safe. */
export function asksIfDone(text: string): boolean {
  return DONENESS.test(normalizeFoodText(text));
}

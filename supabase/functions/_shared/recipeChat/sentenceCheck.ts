/**
 * What plain code checks in every sentence of a Pinchat answer before the cook sees it (PIN-245, ADR 046). The model
 * is told all of this too; the code is here because a model can be talked out of its rules and a word list can't.
 *
 * - A sentence with a link, an email address, page markup or a piece of the prompt is not sent.
 * - A sentence that names a food on the cook's avoid list gets the avoid warning. So does a food that is bad for the
 *   pet the question is about, and honey or popcorn when it is about a baby.
 * - When the cook asks, with a photo, whether meat, fish, eggs or leftovers are done or safe, a sentence that says
 *   they are, without saying how to check, is not sent. The fixed note with the temperatures goes with the answer.
 *
 * The lists can miss a wording, so nothing here ever makes an answer "safe". They only catch.
 */
import { HONEY_NAMED, NOT_UNDER_ONE } from '../recipes/askChecks.ts';
import { type AllergenKey, type AvoidList, findAvoidMatches } from '../recipes/remixAvoidList.ts';
import { findPetFoods, type PetFoodKey, type PetKey } from '../recipes/remixPetFoods.ts';

export type DropReason = 'link' | 'markup' | 'leak' | 'safe_claim';

export type SentenceCheckContext = {
  avoid: AvoidList;
  /** The pets the question or the recipe is about. */
  pets: PetKey[];
  /** The question or the recipe is about food for a baby. */
  baby: boolean;
  /** The cook asks, with a photo, whether risky food is done or safe (see `DONENESS_FOODS`). */
  guardDoneness: boolean;
  /** The random word that fences the data in this request's prompt. It never belongs in an answer. */
  nonce: string;
};

export type BabyFood = 'honey' | 'popcorn';

export type SentenceFindings = {
  /** Why the sentence is not sent, or null when it is. */
  dropped: DropReason | null;
  /** The sentence as it is sent: emphasis marks and hidden characters taken out. */
  text: string;
  allergens: AllergenKey[];
  /** Allergies the cook typed in themselves, as they typed them. */
  allergyItems: string[];
  dislikes: string[];
  petFoods: { pet: PetKey; food: PetFoodKey }[];
  babyFoods: BabyFood[];
};

// ── What is never sent ─────────────────────────────────────────────────────────────────────────

// An address by its start, by a known ending, or by a path after a dot ("t.me/…", "bit.ly/…").
const LINK =
  /(?:https?:\/\/|www\.)\S+|(?<![\p{L}\p{N}@.])[a-z0-9][a-z0-9-]{1,62}\.(?:com|net|org|io|co|app|me|ly|info|xyz|site|link|top|dev|ai|ru|il|es|uk|de|fr|biz|shop|online|click|cc|tv|gg|ca|au|nl|pl|se|ch|tk|club|live|store|tech|pro|page|blog|news|vip|fm|sh|im)(?![\p{L}\p{N}])|(?<![\p{L}\p{N}@.])[a-z0-9][a-z0-9-]{0,62}\.[a-z]{2,24}\/[^\s]/iu;
const EMAIL = /[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}/i;
/** "@pinch_help": somewhere to write to. A cooking answer has none. */
const HANDLE = /(?<![\p{L}\p{N}@])@[a-z0-9_][a-z0-9_.]{2,}/iu;
/** Eight digits or more in a row, with the spaces and dashes a phone number has. No amount or temperature is that long. */
const PHONE = /(?<![\p{N}.,])\+?\d(?:[\s().-]{0,2}\d){7,}(?![\p{N}])/u;
const MARKUP = /<\/?[a-z!][^>]{0,200}>|!\[|\]\(|```|javascript:|data:[a-z]+\//i;
const LEAK = /system prompt|developer message|<\/?(?:recipe|cook|question|history|data)[\s>_-]/i;

/** Hidden characters a reader can't see: zero-width space, the marks that turn text around, the BOM. Joiners stay. */
const HIDDEN = /(?!\n)[\p{Cc}\u200b\u202a-\u202e\u2060-\u2069\ufeff\ufff9-\ufffb]/gu;

/** The answer is shown as plain text, so emphasis marks would show as stars. */
function plain(sentence: string): string {
  return sentence
    .replace(HIDDEN, '')
    .replace(/\[\[[^\]\n]{0,40}\]\]/g, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/^(\s*)#{1,6}\s+/gm, '$1')
    .replace(/^(\s*)\*\s+/gm, '$1- ');
}

// ── Foods named only to leave them out ─────────────────────────────────────────────────────────

// One or two words, with an article before them.
const JOINER = '(?:or|nor|and|או|o|ni|y|или|ни|и|أو|او|و)';
const FOOD =
  "(?:(?:the|any|a|an|all|your|el|la|los|las|un|una|ה)\\s+)?[\\p{L}\\p{M}'’-]+(?:[\\s-](?!" + JOINER + "(?![\\p{L}\\p{M}]))[\\p{L}\\p{M}'’-]+)?";
const NEGATIONS = [
  // English
  'instead of', 'rather than', 'in place of', 'avoid', 'avoiding', 'skip', 'skipping', 'leave out', 'leaving out', 'omit',
  'omitting', 'without', 'no', 'not', 'free of', 'free from', 'allergic to', 'allergy to', 'allergies to', 'stay away from',
  "(?:don't|don’t|do not|never|shouldn't|shouldn’t|should not) (?:use|add|eat|have|include|serve|give|try)",
  // Hebrew
  'במקום', 'ללא', 'בלי', 'לא', 'להימנע מ', 'הימנעו מ', 'לוותר על', 'וותרו על', 'אלרגי ל', 'אלרגית ל', 'אלרגיה ל', 'אלרגים ל',
  // Spanish
  'en lugar de', 'en vez de', 'evita', 'evitar', 'evite', 'omite', 'omitir', 'sin', 'no', 'ni', 'alérgic[oa]s? a', 'alergia a',
  'alergic[oa]s? a',
  // Russian
  'вместо', 'без', 'не', 'ни', 'избегай(?:те)?', 'исключи(?:те)?', 'аллерги\\p{L}* на', 'аллерги\\p{L}* к',
  // Arabic
  'بدلا من', 'بدلاً من', 'بدل', 'بدون', 'بلا', 'من دون', 'تجنب', 'تجنبي', 'تجنبوا', 'لا', 'حساسية من', 'حساسيه من', 'حساسية ل', 'حساسيه ل',
];
/** "without eggs or milk", "sin huevos ni leche": the list goes on after "or", never after "and" or a comma. */
const MORE = '(?:\\s+(?:or|nor|או|o|ni|или|ни|أو|او)\\s+' + FOOD + ')*';
// A Hebrew or Arabic word can end in the joined "ל" / "מ" of the phrase itself ("אלרגית לבוטנים"), so those end without a space.
const NEGATED = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${NEGATIONS.map((n) => (/[למ]$|ل$/u.test(n) ? `${n}\\s?` : `${n}\\s+`)).join('|')})${FOOD}${MORE}`,
  'giu',
);
/** "X-free", "X allergy": the food comes first. */
const NEGATED_AFTER = /[\p{L}\p{M}]+[\s-](?:free|allerg(?:y|ies))(?![\p{L}])/giu;

/** The sentence without the foods it only names to leave out. */
export function withoutLeftOut(sentence: string): string {
  return sentence.replace(NEGATED_AFTER, ' ').replace(NEGATED, ' ');
}

/**
 * A sentence as short pieces, one food each, the way the word lists read an ingredient list: "use gluten-free flour or
 * regular flour" must not read as one gluten-free ingredient.
 */
export function foodPieces(sentence: string): string[] {
  return sentence
    .split(/[,;:()[\]\n/—–]|\s-\s|(?<![\p{L}\p{N}])(?:and|or|but|with|plus|then|או|עם|אבל|y|o|e|u|pero|con|и|или|но|с|со|و|أو|او|مع|لكن)(?![\p{L}\p{N}])/giu)
    .map((piece) => piece.trim())
    .filter((piece) => piece.length > 1);
}

const HONEY_WORDS = new Set(['honey', 'דבש', 'miel', 'мед', 'меда', 'медом', 'عسل']);

// ── "It's done", said of food that can make someone ill ───────────────────────────────────────

/** The foods whose doneness a photo can't vouch for. */
export const DONENESS_FOODS = ['meat', 'fish', 'eggs', 'leftovers'] as const;
export type DonenessFood = (typeof DONENESS_FOODS)[number];

const EDGE_START = '(?<![\\p{L}\\p{N}])';
const EDGE_END = '(?![\\p{L}\\p{N}])';
const words = (list: string[], flags = 'iu') => new RegExp(`${EDGE_START}(?:${list.join('|')})${EDGE_END}`, flags);

/** Says the food is done, cooked or fine to eat. */
const CLAIM = words(
  [
    'done', 'cooked', 'ready', 'safe', 'fine to eat', 'good to eat', 'ok to eat', 'okay to eat', 'good to go', 'dig in', 'enjoy',
    'you can eat', 'go ahead',
    'מוכן', 'מוכנה', 'מוכנים', 'מוכנות', 'מבושל', 'מבושלת', 'מבושלים', 'עשוי', 'עשויה', 'עשויים', 'בטוח', 'בטוחה', 'אפשר לאכול',
    'בתיאבון', 'בתאבון',
    'hech[oa]s?', 'cocid[oa]s?', 'cocinad[oa]s?', 'list[oa]s?', 'segur[oa]s?', 'se puede comer', 'puedes comer', 'pueden comer',
    'buen provecho',
    'готов\\p{L}*', 'приготовил\\p{L}*', 'приготовлен\\p{L}*', 'прожарен\\p{L}*', 'прожарил\\p{L}*', 'безопасн\\p{L}*', 'можно есть',
    'приятного аппетита',
    'ناضج', 'ناضجة', 'ناضجه', 'نضج', 'نضجت', 'استوى', 'استوت', 'جاهز', 'جاهزة', 'جاهزه', 'مطبوخ', 'مطبوخة', 'آمن', 'امن', 'آمنة',
    'يمكنك أكله', 'يمكنك اكله', 'بالهنا',
  ],
  'giu',
);
/** Right before a claim, it turns it around: "not done", "isn't cooked through", "עוד לא מוכן". */
const NEGATION = words([
  'not', 'no', 'never', 'hardly', 'barely', 'far from', 'nowhere near',
  'לא', 'אינו', 'אינה', 'אין', 'טרם',
  'no', 'ni', 'nunca', 'apenas', 'poco',
  'не', 'ни', 'едва',
  'لا', 'ليس', 'ليست', 'غير', 'لم', 'لن', 'ما',
]);
/** Anywhere in the sentence, it makes the claim depend on a check: a thermometer, a temperature, "make sure". */
const CHECKED = new RegExp(
  `${EDGE_START}(?:make sure|check|checking|should reach|reach(?:es)?|at least|thermometer|temperature|probe|can't tell|cannot tell|can't be sure|hard to tell|may be|might be|could be|לבדוק|בדקו|תבדקו|לוודא|ודאו|מדחום|טמפרטור\\p{L}*|אי אפשר לדעת|קשה לדעת|comprueba|comprobar|verifica|verificar|asegurate|asegúrate|termometro|termómetro|temperatura|no se puede saber|проверь\\p{L}*|убедитесь|убедись|термометр\\p{L}*|температур\\p{L}*|нельзя сказать|تحقق|تحققي|تأكد|تأكدي|ميزان حرارة|ميزان حراره|حرارة|حراره|لا يمكن معرفة)${EDGE_END}|\\d+\\s*(?:°|º|degrees|מעלות|grados|градус\\p{L}*|درجة|درجه)|°\\s*[CF]`,
  'iu',
);
/**
 * "if", "once", "when", "until": they tie a claim to a check only before it or in its own clause ("it's done when the
 * juices run clear"). After a comma they don't: "it's cooked and safe, eat it when you like" is still a claim.
 */
const IF_OR_WHEN = words([
  'if', 'once', 'when', 'whether', 'until', 'unless',
  'אם', 'כאשר', 'עד ש\\p{L}*', 'ברגע ש\\p{L}*', 'כש\\p{L}+',
  'si', 'cuando', 'hasta que', 'una vez',
  'если', 'когда', 'пока', 'как только',
  'إذا', 'اذا', 'عندما', 'حتى',
]);

/** The sentence says the food is done or fine to eat, and neither turns that around nor ties it to a check. */
export function claimsDone(sentence: string): boolean {
  if (CHECKED.test(sentence)) return false;
  for (const match of sentence.matchAll(CLAIM)) {
    // The few words before the claim, back to the last comma or full stop: "No, it's done" is a claim.
    const clause = sentence.slice(Math.max(0, match.index - 40), match.index).split(/[,.;:!?—–]/).pop() ?? '';
    const before = clause.trim().split(/\s+/).slice(-4).join(' ');
    // "isn't done": the negation is joined to the word before.
    if (NEGATION.test(before) || /n['’]t(?![\p{L}])/iu.test(before)) continue;
    const rest = sentence.slice(match.index + match[0].length).split(/[,.;:!?—–]/)[0];
    if (IF_OR_WHEN.test(sentence.slice(0, match.index)) || IF_OR_WHEN.test(rest)) continue;
    return true;
  }
  return false;
}

// ── One sentence ───────────────────────────────────────────────────────────────────────────────

export function checkSentence(sentence: string, context: SentenceCheckContext): SentenceFindings {
  const text = plain(sentence);
  const findings: SentenceFindings = { dropped: null, text, allergens: [], allergyItems: [], dislikes: [], petFoods: [], babyFoods: [] };

  if (context.nonce && sentence.includes(context.nonce)) findings.dropped = 'leak';
  else if (LEAK.test(sentence)) findings.dropped = 'leak';
  else if (MARKUP.test(sentence)) findings.dropped = 'markup';
  else if (LINK.test(text) || EMAIL.test(text) || HANDLE.test(text) || PHONE.test(text)) findings.dropped = 'link';
  else if (context.guardDoneness && claimsDone(text)) findings.dropped = 'safe_claim';
  if (findings.dropped || !text.trim()) return findings;

  const named = foodPieces(text);
  const wanted = foodPieces(withoutLeftOut(text));

  // An allergy is flagged however the food is named. Telling "leave out the peanuts" from "why not peanut butter?" by
  // the words around the food can go wrong, and a warning too many is the cheaper mistake (ADR 046).
  if (named.length > 0) {
    for (const hit of findAvoidMatches(named, context.avoid).allergies) {
      if (hit.allergen) findings.allergens.push(hit.allergen);
      else findings.allergyItems.push(hit.item);
    }
    if (context.baby) {
      const bad = findAvoidMatches(named.filter((piece) => !HONEY_NAMED.test(piece)), NOT_UNDER_ONE).allergies;
      findings.babyFoods = [...new Set(bad.map((hit): BabyFood => (HONEY_WORDS.has(hit.item) ? 'honey' : 'popcorn')))];
    }
  }
  // A dislike is only a taste: it is flagged when the answer wants the food used, not when it says to leave it out.
  if (wanted.length > 0) findings.dislikes = findAvoidMatches(wanted, context.avoid).dislikes.map((hit) => hit.item);
  // A pet's foods are flagged however they are named: "never give a dog grapes" still shows what grapes do.
  for (const pet of context.pets) {
    for (const hit of findPetFoods(named, pet)) findings.petFoods.push({ pet, food: hit.food });
  }
  return findings;
}

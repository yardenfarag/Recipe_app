/**
 * The rule check every remix take passes before a cook sees it (PIN-204). Pure: no model calls.
 *
 * - Diet: the variant's forbidden foods (vegan has no honey, kosher never puts meat with dairy…), matched on the take's
 *   ingredient names in English, Hebrew, Spanish, Russian and Arabic.
 * - Allergies: the cook's note carries their allergies (PIN-105); the take must not contain them. Matched with the
 *   apps' own word lists (remixAvoidList.ts, a copy of shared/lib/avoidList.ts).
 * - Faithfulness: what the take says it removed or swapped is gone, and the take differs from the original.
 * - Sanity: ingredients and steps are there, and an amount with a unit is above zero.
 *
 * A word list can miss a food, so passing is not a promise; failing is a reason to repair the take or drop it.
 */

import {
  type AllergenKey,
  type AvoidList,
  findAvoidMatches,
  normalizeFoodText,
  withoutNegatedPhrases,
} from './remixAvoidList.ts';
import { PET_FOOD_KEYS, type PetFoodKey, type PetKey, findLabelsToCheck, findPetFoods } from './remixPetFoods.ts';
import type { RecipeVariantKey } from './recipeVariant.ts';

// ---------------------------------------------------------------------------------------------
// Matcher. The same phrase rules as the avoid list: a trailing * matches any ending, Latin words also match their
// plural, `unless` phrases cancel a match on the same words, and a `free` phrase cancels the whole ingredient.
// ---------------------------------------------------------------------------------------------

type Word = { text: string; prefix: boolean };
type Phrase = Word[];
type FoodGroup = { terms: Phrase[]; unless: Phrase[]; free: Phrase[] };
type RawGroup = { terms: string; unless?: string; free?: string };

const HEBREW_PREFIX_LETTERS = 'והבלמשכ';
const ARABIC_PREFIXES = ['وال', 'بال', 'لل', 'ال', 'و'];

function isLatin(text: string): boolean {
  return /^[a-z0-9]+$/.test(text);
}

function tokenForms(token: string): string[] {
  const first = token.charCodeAt(0);
  if (first >= 0x05d0 && first <= 0x05ea) {
    return token.length >= 3 && HEBREW_PREFIX_LETTERS.includes(token[0]) ? [token, token.slice(1)] : [token];
  }
  if (first >= 0x0600 && first <= 0x06ff) {
    for (const prefix of ARABIC_PREFIXES) {
      if (token.startsWith(prefix) && token.length - prefix.length >= 3) return [token, token.slice(prefix.length)];
    }
  }
  return [token];
}

function toForms(text: string): string[][] {
  const normalized = normalizeFoodText(text);
  return normalized ? normalized.split(' ').map(tokenForms) : [];
}

function compilePhrase(raw: string): Phrase {
  const words: Phrase = [];
  for (const rawWord of raw.trim().split(/\s+/)) {
    const prefix = rawWord.endsWith('*');
    const tokens = normalizeFoodText(rawWord).split(' ').filter(Boolean);
    tokens.forEach((text, index) => words.push({ text, prefix: prefix && index === tokens.length - 1 }));
  }
  return words;
}

function compileList(raw: string | undefined): Phrase[] {
  return (raw ?? '').split(',').map(compilePhrase).filter((phrase) => phrase.length > 0);
}

function group(raw: RawGroup): FoodGroup {
  return { terms: compileList(raw.terms), unless: compileList(raw.unless), free: compileList(raw.free) };
}

function wordMatches(forms: string[], word: Word): boolean {
  return forms.some((form) =>
    form === word.text ||
    (word.prefix
      ? form.startsWith(word.text)
      : isLatin(word.text) && (form === `${word.text}s` || form === `${word.text}es`))
  );
}

function phraseAt(forms: string[][], start: number, phrase: Phrase): boolean {
  if (start + phrase.length > forms.length) return false;
  return phrase.every((word, offset) => wordMatches(forms[start + offset], word));
}

function hasPhrase(forms: string[][], phrase: Phrase): boolean {
  for (let start = 0; start < forms.length; start++) if (phraseAt(forms, start, phrase)) return true;
  return false;
}

function inGroup(name: string, food: FoodGroup): boolean {
  const forms = toForms(name);
  if (forms.length === 0) return false;
  if (food.free.some((phrase) => hasPhrase(forms, phrase))) return false;
  const blocked = new Array(forms.length).fill(false);
  for (const phrase of food.unless) {
    for (let start = 0; start < forms.length; start++) {
      if (phraseAt(forms, start, phrase)) phrase.forEach((_, offset) => (blocked[start + offset] = true));
    }
  }
  return food.terms.some((phrase) => {
    for (let start = 0; start < forms.length; start++) {
      if (phraseAt(forms, start, phrase) && phrase.every((_, offset) => !blocked[start + offset])) return true;
    }
    return false;
  });
}

// ---------------------------------------------------------------------------------------------
// Food groups the avoid list doesn't have. Dairy, eggs, fish, shellfish, gluten, soy, peanuts and pork come from it.
// ---------------------------------------------------------------------------------------------

/** Words that make an ingredient a stand-in ("vegan sausage", "plant-based chicken"). */
const PLANT_FREE = `
  vegan*, vegetarian, veggie, plant based, plant, meatless, meat free, meat substitute, mock, faux, soy, tofu,
  seitan, tempeh, jackfruit,
  טבעוני*, צמחוני*, צמחי, צמחית, תחליף*, סויה, טופו, ללא בשר,
  vegano, vegana, vegetal, vegetariano, vegetariana, sin carne, soja,
  веган*, вегетариан*, растительн*, соев*, постн*,
  نباتي*, صويا
`;

const RAW_GROUPS = {
  meat: {
    terms: `
      meat, beef, steak, veal, lamb, mutton, goat, venison, bison, rabbit, hare, ground beef, mince, minced meat,
      meatball, brisket, sirloin, ribeye, rib eye, tenderloin, filet mignon, short rib, oxtail, salami, pepperoni,
      sausage, hot dog, frankfurter, bratwurst, kielbasa, jerky, bologna, pastrami, corned beef, tallow, suet,
      bone broth, beef broth, beef stock, bone marrow, liver, kidney, ham, bacon, pork, lard, prosciutto, pancetta,
      chorizo, guanciale, mortadella,
      בשר, בקר, עגל, כבש, טלה, אנטריקוט, סטייק, נקניק*, סלמי, פסטרמה, אסאדו, חזיר, בייקון, קבב, קציצות בשר,
      carne, res, ternera, vaca, buey, cordero, cabrito, cerdo, conejo, venado, chuleta, bistec, solomillo,
      salchicha, salchichon, embutido, longaniza, morcilla, carne picada, albondiga*, jamon, tocino, panceta,
      мяс*, говядин*, говяж*, телятин*, телячь*, баранин*, бараньи*, ягнят*, ягненок*, колбас*, сосиск*,
      сардельк*, фарш*, стейк*, бифштекс*, кролик*, крольчатин*, оленин*, свин*, бекон*, ветчин*, сало, шпик,
      لحم, لحمة, لحوم, بقر, عجل, غنم, خروف, ضان, ماعز, ارنب, سجق, نقانق, مرتديلا, بسطرمة, كفتة, ستيك, خنزير
    `,
    unless: `
      cauliflower steak, mushroom steak, tofu steak, eggplant steak, cabbage steak, portobello steak, tuna steak,
      salmon steak, fish steak, swordfish steak, coconut meat, crab meat, lamb s lettuce, lambs lettuce,
      kidney bean*, goat cheese, goat s cheese, goats cheese, goat milk, goat yogurt, beef tomato*, hot dog bun*,
      coconut bacon, mushroom bacon, eggplant bacon, carrot bacon, rice paper bacon,
      мясист*, крабов* мяс*
    `,
    free: PLANT_FREE,
  },
  poultry: {
    terms: `
      chicken, hen, turkey, duck, goose, quail, pheasant, poussin, capon, schmaltz, foie gras, giblets,
      עוף, עופות, תרנגול*, הודו, ברווז, אווז, פרגית, פרגיות, כרעיים, שוקיים, כנפיים,
      pollo, gallina, pavo, pato, ganso, codorniz, pechuga*, muslo*, alita*,
      куриц*, курин*, кура, куры, курят*, цыпл*, индейк*, индюш*, утк*, утин*, утят*, гусь, гуся, гусин*,
      перепел*, бройлер*,
      دجاج, دجاجة, فراخ, فروج, ديك رومي, حبش, بط, بطة, اوز, وز, سمان
    `,
    unless: `
      chicken of the woods, hen of the woods, duck sauce, chicken egg*, huevo* de gallina, ביצי עוף, ביצת עוף,
      курин* яйц*, яйц* курин*, بيض دجاج, אגוז הודו
    `,
    free: PLANT_FREE,
  },
  honey: {
    terms: `honey, honeycomb, bee pollen, דבש, miel, мед, меда, медом, медов*, عسل`,
    unless: `
      honeydew, honeydew melon, honey mushroom, agave honey, date honey, דבש תמרים, miel de agave, miel de arce,
      miel de maple, miel de palma, miel de cana, عسل اسود
    `,
    free: `vegan*, plant based, טבעוני*, vegano, vegana, веган*, نباتي*`,
  },
  gelatin: {
    terms: `gelatin, gelatine, gelatina, aspic, ג לטין, ג'לטין, желатин*, جيلاتين`,
    free: `vegan*, plant based, agar, טבעוני*, vegano, vegana, веган*, نباتي*`,
  },
  /** Gelatin that doesn't say it's from a kosher or halal source. */
  gelatinUnknown: {
    terms: `gelatin, gelatine, gelatina, aspic, ג לטין, ג'לטין, желатин*, جيلاتين`,
    free: `
      vegan*, plant based, agar, fish, beef, bovine, kosher, halal, טבעוני*, כשר*, דגים, בקר, vegano, pescado,
      res, веган*, рыбн*, говяж*, نباتي*, حلال, بقري, سمك
    `,
  },
  /** Refined sugar and syrups made from it. Paleo allows honey, maple syrup and dates. */
  refinedSugar: {
    terms: `
      sugar, brown sugar, powdered sugar, icing sugar, caster sugar, cane sugar, corn syrup, golden syrup,
      glucose, dextrose, molasses, treacle, condensed milk, caramel, jam, marshmallow*, chocolate chips,
      ketchup, bbq sauce, barbecue sauce, teriyaki, hoisin, sweet chili sauce, sweet chilli sauce,
      סוכר, סירופ תירס, גלוקוזה, מולסה, חלב מרוכז, ריבה, קרמל, קטשופ, רוטב ברביקיו, רוטב טריאקי, צ'ילי מתוק,
      azucar, jarabe de maiz, glucosa, melaza, leche condensada, mermelada, caramelo, salsa barbacoa,
      сахар*, патока, патоки, сгущенк*, варень*, джем*, карамел*, кетчуп*, соус барбекю,
      سكر, دبس سكر, حليب مكثف, مربى, كراميل, كاتشب, كاتشاب, صلصة باربكيو
    `,
    unless: `
      sugar snap, sugar snap peas, snap peas, coconut sugar, palm sugar, date sugar, maple sugar, סוכר קוקוס,
      azucar de coco, кокосов* сахар*, سكر جوز هند, сахарн* горох*
    `,
    // Keto's sugar-free sweeteners, powdered ones too ("powdered allulose", "אבקת אריתריטול").
    free: `
      sugar free, sugarless, no sugar, no added sugar, unsweetened, keto, monk fruit, monkfruit, erythritol, stevia,
      allulose, xylitol, sucralose, swerve, sweetener, sugar substitute, sugar replacement, sugar alternative,
      ללא סוכר, ממתיק, סטיביה, אריתריטול, אלולוז, קסיליטול, מונק פרוט, פרי הנזיר, סוכרלוז, תחליף סוכר,
      sin azucar, edulcorante, stevia, eritritol, alulosa, xilitol, fruta del monje,
      без сахара, сахарозаменител*, подсластител*, стеви*, эритрит*, аллюлоз*, ксилит*,
      بدون سكر, خالي من السكر, محلي, ستيفيا, اريثريتول
    `,
  },
  /** Sweeteners paleo allows and keto doesn't. */
  naturalSugar: {
    terms: `
      maple syrup, agave, date syrup, dates, coconut sugar, palm sugar, silan, rice syrup,
      סילאן, סירופ מייפל, מייפל, תמרים, אגבה, sirope de arce, jarabe de arce, datiles, agave,
      кленов* сироп*, финик*, агав*, دبس, تمر, تمور, شراب القيقب
    `,
    free: `
      sugar free, sugarless, keto, monk fruit, monkfruit, erythritol, allulose, stevia, xylitol, sucralose, swerve,
      ללא סוכר, אריתריטול, אלולוז, סטיביה, מונק פרוט, sin azucar, без сахара, بدون سكر
    `,
  },
  /** Grains and grain products outside the gluten list, and every flour that isn't nut, seed or coconut. */
  grains: {
    terms: `
      flour, rice, corn, cornstarch, cornflour, corn starch, cornmeal, polenta, maize, grits, quinoa, millet,
      buckwheat, sorghum, amaranth, teff, popcorn, cornflakes, cereal, tortilla, starch,
      קמח, אורז, תירס, קורנפלור, עמילן, פולנטה, קינואה, דוחן, כוסמת, פתיתים,
      harina, arroz, maiz, maicena, almidon, fecula, polenta, quinoa, quinua, mijo, trigo sarraceno,
      мук*, рис, риса, рисом, рисов*, кукуруз*, крахмал*, полент*, киноа, пшен*, гречк*, гречнев*,
      طحين, دقيق, ارز, رز, ذرة, نشا, نشاء, كينوا, دخن, برغل
    `,
    unless: `
      almond flour, coconut flour, cassava flour, tapioca flour, arrowroot flour, hazelnut flour, flaxseed flour,
      flax flour, sunflower seed flour, pumpkin seed flour, walnut flour, pecan flour, almond meal, coconut meal,
      tiger nut flour, plantain flour, banana flour, tapioca starch, arrowroot starch, arrowroot, cauliflower rice,
      riced cauliflower, broccoli rice, rice vinegar, rice wine vinegar, rice wine, corn salad,
      קמח שקדים, קמח קוקוס, אורז כרובית, עמילן טפיוקה, קמח טפיוקה, חומץ אורז,
      harina de almendra, harina de coco, harina de yuca, arroz de coliflor, vinagre de arroz,
      миндальн* мук*, кокосов* мук*, мук* миндальн*, рисов* уксус*, капустн* рис*,
      دقيق لوز, طحين لوز, دقيق جوز هند, طحين جوز هند, ارز قرنبيط, خل ارز
    `,
  },
  /** Starches paleo allows and keto doesn't. */
  starchyKeto: {
    terms: `
      potato, potatoes, sweet potato, yam, plantain, tapioca, arrowroot, cassava, tapioca starch,
      cassava flour, tapioca flour, arrowroot flour, banana, mango, grapes, raisins, pineapple,
      תפוח אדמה, תפוחי אדמה, תפו א, בטטה, בננה, מנגו, ענבים, צימוקים, אננס, טפיוקה,
      patata, papa, batata, boniato, camote, yuca, mandioca, tapioca, platano, mango, uvas, pasas, pina,
      картоф*, картошк*, батат*, тапиок*, маниок*, банан*, манго, виноград*, изюм*, ананас*,
      بطاطس, بطاطا, بطاطا حلوة, كسافا, تابيوكا, موز, مانجو, عنب, زبيب, اناناس
    `,
    unless: `sweet potato leaves, banana shallot*, banana pepper*, banana leaf, banana leaves, банан* шалот*`,
  },
  /** Beans, lentils, chickpeas and peas. Paleo also drops soy and peanuts (from the avoid list). */
  legumes: {
    terms: `
      bean, beans, chickpea, garbanzo, lentil, pea, peas, hummus, houmous, refried beans, baked beans, black beans,
      kidney beans, cannellini, fava, falafel,
      שעועית, חומוס, עדשים, עדשה, אפונה, פול, פלאפל,
      frijol*, judia*, alubia*, garbanzo*, lenteja*, habas, guisante*, arveja*, hummus,
      фасол*, нут, нута, нутом, чечевиц*, горох*, горош*, бобы, бобов*, хумус*, фалафел*,
      فاصوليا, حمص, عدس, فول, بازلاء, بازيلا, فلافل
    `,
    unless: `
      green bean, green beans, string bean, string beans, french beans, runner beans, wax beans, snow peas,
      snap peas, sugar snap, mangetout, vanilla bean, coffee bean, coffee beans, cocoa bean, cocoa beans, cacao beans,
      jelly beans, butterfly pea, bean sprout*,
      שעועית ירוקה, judias verdes, ejotes, стручков* фасол*, зелен* фасол*, перец горош*, горош* перц*,
      فاصوليا خضراء
    `,
  },
  /** Seed oils and things made with them (paleo). Olive, avocado, coconut and nut oils are fine. */
  seedOils: {
    terms: `
      oil, vegetable oil, canola, rapeseed, sunflower oil, soybean oil, corn oil, cottonseed, safflower,
      grapeseed oil, margarine, shortening, mayonnaise, mayo,
      שמן, שמן קנולה, שמן חמניות, שמן צמחי, מרגרינה, מיונז,
      aceite, aceite vegetal, aceite de girasol, aceite de canola, margarina, mayonesa,
      растительн* масл*, подсолнечн* масл*, рапсов*, кукурузн* масл*, маргарин*, майонез*,
      زيت, زيت نباتي, زيت دوار الشمس, سمن نباتي, مارجرين, مايونيز
    `,
    unless: `
      olive oil, avocado oil, coconut oil, walnut oil, macadamia oil, almond oil, sesame oil, truffle oil,
      avocado mayonnaise, avocado mayo, avocado oil mayonnaise, avocado oil mayo, olive oil mayonnaise,
      שמן זית, שמן אבוקדו, שמן קוקוס, שמן שומשום, aceite de oliva, aceite de aguacate, aceite de coco,
      оливков* масл*, масл* оливков*, кокосов* масл*, масл* авокадо, زيت زيتون, زيت الزيتون, زيت جوز هند,
      زيت افوكادو, زيت سمسم
    `,
  },
  alcohol: {
    terms: `
      wine, beer, mirin, sake, rum, vodka, brandy, cognac, whiskey, whisky, bourbon, tequila, mezcal, liqueur,
      kahlua, amaretto, sherry, marsala, vermouth, port wine, champagne, prosecco, cooking wine, shaoxing, ale,
      stout, lager, grand marnier, cointreau, triple sec, baileys, schnapps, ouzo, arak, raki, soju, hard cider, gin,
      יין, בירה, וודקה, רום, ברנדי, קוניאק, ויסקי, ליקר, מירין, סאקה, ערק, שמפניה,
      vino, cerveza, ron, vodka, brandy, conac, whisky, licor, jerez, tequila, cava,
      вино, вина, вином, винн*, пив*, водк*, ром, рома, ромом, коньяк*, бренди, виски, ликер*, херес*, мирин, саке,
      текил*, шампанск*,
      نبيذ, خمر, بيرة, فودكا, روم, براندي, كونياك, ويسكي, ليكيور, ميرين, ساكي, عرق
    `,
    unless: `
      wine vinegar, red wine vinegar, white wine vinegar, rice wine vinegar, sherry vinegar, champagne vinegar,
      ginger beer, root beer, rum extract, non alcoholic, alcohol free, dealcoholized,
      חומץ יין, vinagre de vino, vinagre de jerez, винн* уксус*, خل نبيذ, خل عنب, عرق سوس
    `,
    free: `non alcoholic, alcohol free, ללא אלכוהול, sin alcohol, безалкогольн*, بدون كحول, خالي من الكحول`,
  },
  /** Land animals and fish kosher rules forbid, besides pork and shellfish (from the avoid list). */
  nonKosher: {
    terms: `
      rabbit, hare, horse, frog, boar, catfish, eel, unagi, monkfish, shark, sturgeon,
      ארנב, ארנבת, סוס, צפרדע, שפמנון, צלופח, כריש,
      conejo, liebre, caballo, rana, jabali, bagre, anguila, rape, tiburon, esturion,
      кролик*, крольчатин*, заяц, зайчатин*, конин*, лягуш*, кабан*, сом, сома, сомом, угор*, угря, акул*, осетр*,
      ارنب, حصان, ضفدع, قرموط, انقليس, ثعبان بحر, قرش
    `,
  },
  /** Foods a high-protein take can add. */
  protein: {
    terms: `
      egg, egg white, greek yogurt, skyr, cottage cheese, quark, ricotta, protein powder, whey, tofu, tempeh,
      edamame, seitan, lentil, chickpea, beans, quinoa, hemp seeds, parmesan, cheese, chicken, turkey, beef, tuna,
      salmon, shrimp, fish, pork rinds, chickpea flour, peanut butter, nutritional yeast, collagen, cod, sardines,
      paneer, halloumi, soya chunks, soy chunks, tvp, textured vegetable protein, dal, chana, rajma, moong, lamb,
      פניר, חלומי,
      ביצה, ביצים, חלבון, יוגורט יווני, סקייר, קוטג', גבינ*, אבקת חלבון, טופו, עדשים, חומוס, קינואה, עוף, הודו,
      טונה, סלמון, דג, דגים, דגי, אדממה,
      huevo*, clara*, yogur griego, requeson, queso, proteina, tofu, lenteja*, garbanzo*, pollo, pavo, atun,
      salmon, pescado,
      яйц*, яичн* белк*, греческ* йогурт*, творог*, сыр*, протеин*, тофу, чечевиц*, нут*, куриц*, курин*, индейк*,
      тунец, тунц*, лосос*, рыб*, панир,
      بيض, بياض بيض, زبادي يوناني, جبن*, بروتين, توفو, عدس, حمص, دجاج, ديك رومي, تونة, سلمون, سمك, بانير
    `,
  },
} satisfies Record<string, RawGroup>;

type GroupKey = keyof typeof RAW_GROUPS;

let compiled: Record<GroupKey, FoodGroup> | null = null;

function foodGroup(key: GroupKey): FoodGroup {
  if (!compiled) {
    compiled = Object.fromEntries(
      Object.entries(RAW_GROUPS).map(([name, raw]) => [name, group(raw)]),
    ) as Record<GroupKey, FoodGroup>;
  }
  return compiled[key];
}

/** Ingredient names in one of the avoid list's allergens (dairy is `milk`). */
function allergenHits(names: string[], allergen: AllergenKey): string[] {
  return findAvoidMatches(names, { allergies: [allergen], otherAllergies: [], dislikes: [] }).allergies.flatMap(
    (hit) => hit.ingredients,
  );
}

function porkHits(names: string[]): string[] {
  return findAvoidMatches(names, { allergies: [], otherAllergies: [], dislikes: ['pork'] }).dislikes.flatMap(
    (hit) => hit.ingredients,
  );
}

/** A food a diet rules out, with how to find it in a list of ingredient names. */
type FoodCheck = { label: string; find: (names: string[]) => string[] };

const groupCheck = (key: GroupKey, label: string): FoodCheck => ({
  label,
  find: (names) => names.filter((name) => inGroup(name, foodGroup(key))),
});
const allergenCheck = (key: AllergenKey, label: string): FoodCheck => ({
  label,
  find: (names) => allergenHits(names, key),
});

/**
 * Names that say they are a plant or dairy-free stand-in ("plant butter", "non-dairy creamer", "vegan mayo"), or are
 * mushrooms named after an animal ("oyster mushrooms": the avoid list reads "פטריות אויסטר" as shellfish).
 */
const ANIMAL_STAND_IN = group({
  terms: `
    vegan*, plant, plant based, dairy free, non dairy, nondairy, meatless, meat free, egg free, eggless, parve, pareve,
    mushroom*, טבעוני*, צמחי, צמחית, צמחוני*, פרווה, ללא חלב, פטרי*, vegano, vegana, vegetal, sin lacteos, seta*,
    hongo*, champinon*, веган*, растительн*, постн*, гриб*, вешенк*, نباتي*, فطر, مشروم
  `,
});

/** An animal-product check that lets stand-ins through. Allergy checks don't use it: a stand-in can hold an allergen. */
function animal(check: FoodCheck): FoodCheck {
  return { label: check.label, find: (names) => check.find(names).filter((name) => !inGroup(name, ANIMAL_STAND_IN)) };
}

const MEAT = animal(groupCheck('meat', 'meat'));
const POULTRY = animal(groupCheck('poultry', 'poultry'));
const FISH = animal(allergenCheck('fish', 'fish'));
const SHELLFISH = animal(allergenCheck('shellfish', 'shellfish or seafood'));
/**
 * A plant milk, cream, yogurt, cheese or butter named with a word or two between its base and the dairy word:
 * "unsweetened cashew cooking cream", "soy whipping cream", "almond Greek-style yogurt". The avoid list only knows
 * "cashew cream" and the like written together, and a remix of 4 Dec 2026 lost two of three vegan takes to this
 * (PIN-206). Not across "and", "or" or "with" ("rice and cheese" is still cheese). English only: the other languages
 * put the base after the dairy word ("שמנת קוקוס", "crema de coco"), which the avoid list already reads.
 */
const PLANT_DAIRY =
  /\b(?:soy|soya|oat|almond|cashew|coconut|rice|hemp|pea|hazelnut|macadamia|pistachio|nut|plant)(?:\s+(?!(?:and|or|with|plus)\b)[a-z]+){1,2}\s+(?:milk|cream|creamer|yogurt|yoghurt|cheese|butter)\b/;

function isPlantDairy(name: string): boolean {
  return PLANT_DAIRY.test(name.toLowerCase().replace(/[^a-z]+/g, ' '));
}

const DAIRY_ANIMAL = animal(allergenCheck('milk', 'dairy'));
const DAIRY: FoodCheck = {
  label: DAIRY_ANIMAL.label,
  find: (names) => DAIRY_ANIMAL.find(names).filter((name) => !isPlantDairy(name)),
};
/** The dairy among these names, without plant milks and the like. */
export const findDairy = (names: string[]): string[] => DAIRY.find(names);
const EGGS = animal(allergenCheck('eggs', 'eggs'));
const HONEY = animal(groupCheck('honey', 'honey'));
const GELATIN = animal(groupCheck('gelatin', 'gelatin'));
const GELATIN_UNKNOWN = groupCheck('gelatinUnknown', 'gelatin of unknown source');
const GLUTEN = allergenCheck('gluten', 'gluten');
const PORK: FoodCheck = animal({ label: 'pork', find: porkHits });
const ALCOHOL = groupCheck('alcohol', 'alcohol');
const NON_KOSHER = groupCheck('nonKosher', 'a non-kosher animal or fish');
const REFINED_SUGAR = groupCheck('refinedSugar', 'sugar or a sugary sauce');
const NATURAL_SUGAR = groupCheck('naturalSugar', 'a sugary sweetener');
const GRAINS: FoodCheck = {
  label: 'grains, flour or starch',
  find: (names) => {
    const hits = new Set(allergenHits(names, 'gluten'));
    return names.filter((name) => hits.has(name) || inGroup(name, foodGroup('grains')));
  },
};
const STARCHY_KETO = groupCheck('starchyKeto', 'a starchy or high-sugar food');
const LEGUMES = groupCheck('legumes', 'beans, lentils, chickpeas or peas');
const SOY = allergenCheck('soy', 'soy');
const PEANUTS = allergenCheck('peanuts', 'peanuts');
const SEED_OILS = groupCheck('seedOils', 'seed oil or a product made with it');

const PET_FOOD_ENGLISH: Record<PetFoodKey, string> = {
  onion: 'onion or one of its family',
  garlic: 'garlic',
  chocolate: 'chocolate or cocoa',
  coffee: 'a drink or food with caffeine',
  grapes: 'grapes or raisins',
  macadamia: 'macadamia',
  xylitol: 'xylitol',
  alcohol: 'alcohol',
  tamarind: 'tamarind',
  cream_of_tartar: 'cream of tartar',
};

/** What is bad for this pet (PIN-241), and bought products that often have onion or garlic. */
function petChecks(pet: PetKey): FoodCheck[] {
  return [
    ...PET_FOOD_KEYS.map((food) => ({
      label: PET_FOOD_ENGLISH[food],
      find: (names: string[]) => findPetFoods(names, pet).find((hit) => hit.food === food)?.ingredients ?? [],
    })),
    {
      label: 'a product that often has onion or garlic (name one "without onion or garlic", or leave it out)',
      find: findLabelsToCheck,
    },
  ];
}

/** What each variant rules out. Healthier, low-carb, high-protein and Mediterranean are directions, not lists. */
const FORBIDDEN: Partial<Record<RecipeVariantKey, FoodCheck[]>> = {
  vegan: [MEAT, POULTRY, FISH, SHELLFISH, DAIRY, EGGS, HONEY, GELATIN],
  vegetarian: [MEAT, POULTRY, FISH, SHELLFISH, GELATIN],
  pescatarian: [MEAT, POULTRY, GELATIN_UNKNOWN],
  gluten_free: [GLUTEN],
  dairy_free: [DAIRY],
  keto: [REFINED_SUGAR, NATURAL_SUGAR, HONEY, GRAINS, STARCHY_KETO, LEGUMES],
  paleo: [DAIRY, REFINED_SUGAR, GRAINS, LEGUMES, SOY, PEANUTS, SEED_OILS],
  halal: [PORK, ALCOHOL, GELATIN_UNKNOWN],
  kosher: [PORK, SHELLFISH, NON_KOSHER, GELATIN_UNKNOWN],
  dog_friendly: petChecks('dog'),
  // Most cats can't digest milk, so it stays out of what we call cat-friendly. It isn't a warning on recipes.
  cat_friendly: [...petChecks('cat'), DAIRY],
};

// ---------------------------------------------------------------------------------------------
// The check
// ---------------------------------------------------------------------------------------------

export type RemixRuleCode =
  | 'forbidden'
  | 'meat_with_dairy'
  | 'allergen'
  | 'removed_still_present'
  | 'unchanged'
  | 'no_new_protein'
  | 'no_ingredients'
  | 'no_steps'
  | 'bad_amount';

export interface RemixViolation {
  rule: RemixRuleCode;
  /** The ingredient it is about, as the take wrote it. */
  ingredient?: string;
  /** What is wrong, in English, for the repair prompt and the logs. */
  detail: string;
}

export interface RuleIngredient {
  name: string;
  quantity: number;
  unit: string;
}

export interface RuleRecipe {
  ingredients: RuleIngredient[];
  instructions: { step: number; text: string }[];
}

export interface RuleTake extends RuleRecipe {
  removed?: string[];
  key_swaps?: { old: string; new: string }[];
}

export interface RemixRuleInput {
  original: RuleRecipe;
  take: RuleTake;
  variant?: RecipeVariantKey;
  /** The cook's note, which carries their allergies. */
  instruction?: string;
}

const VARIANT_LABEL: Record<RecipeVariantKey, string> = {
  healthier: 'healthier',
  vegan: 'vegan',
  vegetarian: 'vegetarian',
  gluten_free: 'gluten-free',
  dairy_free: 'dairy-free',
  low_carb: 'low-carb',
  high_protein: 'high-protein',
  keto: 'keto',
  mediterranean: 'Mediterranean',
  paleo: 'paleo',
  pescatarian: 'pescatarian',
  halal: 'halal',
  kosher: 'kosher',
  dog_friendly: 'dog-friendly',
  cat_friendly: 'cat-friendly',
};

/** The avoid list's allergens as allergyInstruction() writes them in the note. */
const ALLERGEN_BY_ENGLISH: Record<string, AllergenKey> = {
  'milk and dairy': 'milk',
  eggs: 'eggs',
  fish: 'fish',
  shellfish: 'shellfish',
  'tree nuts': 'tree_nuts',
  peanuts: 'peanuts',
  'gluten and wheat': 'gluten',
  soy: 'soy',
  sesame: 'sesame',
  'meat and poultry': 'meat',
};

const ALLERGY_NOTE = /I am allergic to (.+?): remove anything that contains them/i;

/** The allergies in a remix note, as the apps write them (allergyInstruction in shared/lib/avoidList.ts). */
export function allergiesFromNote(instruction: string | undefined): AvoidList | null {
  const match = instruction?.match(ALLERGY_NOTE);
  if (!match) return null;
  const allergies: AllergenKey[] = [];
  const otherAllergies: string[] = [];
  for (const raw of match[1].split(',')) {
    const item = raw.trim();
    if (!item) continue;
    const key = ALLERGEN_BY_ENGLISH[item.toLowerCase()];
    if (key) {
      if (!allergies.includes(key)) allergies.push(key);
    } else if (!otherAllergies.includes(item)) {
      otherAllergies.push(item);
    }
  }
  return allergies.length || otherAllergies.length ? { allergies, otherAllergies, dislikes: [] } : null;
}

function stem(token: string): string {
  if (!isLatin(token) || token.length <= 3) return token;
  if (token.endsWith('ies') && token.length > 4) return `${token.slice(0, -3)}y`;
  if (token.endsWith('es') && token.length > 4 && /(ch|sh|x|ss|o)es$/.test(token)) return token.slice(0, -2);
  if (token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  return token;
}

function tokens(name: string): string[] {
  return normalizeFoodText(name).split(' ').filter(Boolean).map(stem);
}

/** Every word of `part` is in `whole` (plurals forgiven): "cornstarch" in "cornstarch slurry". */
function containsAll(whole: string[], part: string[]): boolean {
  return part.length > 0 && part.every((word) => whole.includes(word));
}

/**
 * Words that only describe an ingredient ("unsalted", "melted"). An ingredient with only these added is still the
 * same one: "unsalted butter" is butter, but "almond butter" and "avocado oil" are not "butter" and "oil".
 */
const DESCRIPTORS = new Set(
  `
  unsalted salted melted softened cold chilled room temperature fresh freshly chopped minced diced sliced grated
  shredded ground dried large medium small extra virgin plain whole all purpose boneless skinless raw cooked finely
  roughly divided optional for frying deep serving to taste of and or the a about low sodium organic frozen thawed
  packed heavy sifted beaten cubed cut into piece strip inch cm plus more additional crushed toasted ripe peeled
  halved quartered warm regular store bought homemade
  קצוץ קצוצה קצוצים מומס מומסת רך רכה קר קרה טרי טריה טריים מגורר מגוררת פרוס פרוסה לטיגון להגשה לפי הטעם
  `
    .split(/\s+/)
    .filter(Boolean)
    .map(stem),
);

/** The take still has this original ingredient: the same words, with at most a few describing ones added. */
function stillPresent(original: string, takeNames: string[]): string | null {
  const want = tokens(original);
  if (want.length === 0) return null;
  for (const name of takeNames) {
    const have = tokens(name);
    if (!containsAll(have, want)) continue;
    if (have.every((word) => want.includes(word) || DESCRIPTORS.has(word))) return name;
  }
  return null;
}

/** The original ingredients a name stands for ("700 g chicken tenders" and "chicken" both mean "chicken tenders"). */
function originalsFor(name: string, originals: string[]): string[] {
  const have = tokens(name);
  if (have.length === 0) return [];
  return originals.filter((original) => {
    const want = tokens(original);
    return containsAll(want, have) || containsAll(have, want);
  });
}

/**
 * The one original ingredient a "removed" or swapped name clearly means, for the faithfulness check. Stricter than
 * originalsFor: "tomato ketchup" means the original "tomato ketchup", never also the plain "tomato" next to it (a
 * Masala Pasta remix lost every take to that, 2 Dec 2026). An ambiguous name claims nothing: a missed false claim
 * costs less than dropping a good take.
 */
function claimedOriginals(name: string, originals: string[]): string[] {
  const core = (words: string[]) => words.filter((word) => !DESCRIPTORS.has(word) && !/^[\d.,/½¼¾⅓⅔⅛]+$/.test(word));
  const have = core(tokens(name));
  if (have.length === 0) return [];
  const same = originals.filter((original) => {
    const want = core(tokens(original));
    return want.length === have.length && containsAll(want, have);
  });
  if (same.length > 0) return same;
  // The name adds an amount or a unit ("700 g chicken tenders"): the most specific original it contains, if one is.
  const inside = originals
    .map((original) => ({ original, size: core(tokens(original)).length }))
    .filter(({ original }) => containsAll(tokens(name), core(tokens(original))))
    .sort((a, b) => b.size - a.size);
  if (inside.length > 0 && (inside.length === 1 || inside[0].size > inside[1].size)) return [inside[0].original];
  // The name is shorter ("chicken" for "chicken tenders"): only when it can mean one original.
  const wider = originals.filter((original) => containsAll(tokens(original), have));
  return wider.length === 1 ? wider : [];
}

function matchesOriginal(name: string, originals: string[]): boolean {
  return originalsFor(name, originals).length > 0;
}

/** Units or names that need no amount: seasoning to taste, a garnish, oil to fry in or grease with. */
const NO_AMOUNT_UNIT =
  /taste|optional|garnish|as needed|for frying|for serving|for greasing|for brushing|for coating|for dusting|for the pan|for the rack|for baking|spray|לפי הטעם|לקישוט|לטיגון|למשיחה|לשימון|al gusto|opcional|para freir|по вкусу|для жарки|для смазывания|حسب الرغبة|حسب الذوق|للقلي|للدهن/i;

/**
 * Added with no amount and still fine: the cook uses what the step says (water, salt, pepper, ice). The eval of
 * 2 Dec 2026 saw repairs spent on "water" alone (PIN-204).
 */
const NO_AMOUNT_STAPLE =
  /^(?:water|cold water|warm water|hot water|ice|ice water|salt|kosher salt|sea salt|pepper|black pepper|salt and pepper|מים|מי קרח|קרח|מלח|פלפל|פלפל שחור|מלח ופלפל|agua|sal|pimienta|вода|лёд|лед|соль|перец|вода со льдом|ماء|ملح|فلفل|ثلج)$/iu;

/** An oil named on its own ("canola oil", "שמן קנולה"): with no amount it is the frying oil, renamed. */
const OIL = /\boil\b|שמן|aceite|масло|زيت/iu;

function sameAmount(originalName: string, takeName: string, before: RuleIngredient[], after: RuleIngredient[]): boolean {
  const was = before.find((i) => i.name.trim() === originalName);
  const is = after.find((i) => ingredientName(i.name) === takeName);
  if (!was || !is) return true;
  return was.quantity === is.quantity && normalizeFoodText(was.unit) === normalizeFoodText(is.unit);
}

function sameRecipe(a: RuleRecipe, b: RuleRecipe): boolean {
  const ingredient = (i: RuleIngredient) => `${normalizeFoodText(i.name)}|${i.quantity}|${normalizeFoodText(i.unit)}`;
  const steps = (r: RuleRecipe) => r.instructions.map((s) => normalizeFoodText(s.text)).join('\n');
  const left = a.ingredients.map(ingredient).sort().join('\n');
  const right = b.ingredients.map(ingredient).sort().join('\n');
  return left === right && steps(a) === steps(b);
}

/**
 * What to check of an ingredient name: without a note on what it replaces. "שמן קנולה (במקום חמאה)" is canola oil,
 * not butter (a kosher take was flagged for it, 2 Dec 2026).
 */
const REPLACES_NOTE =
  /\s*[(\[]?\s*(?:instead of|in place of|replacing|replaces|swapped for|substitute for|במקום|תחליף ל|en lugar de|en vez de|вместо|взамен|بدلا من|بدلاً من)[^)\]]*[)\]]?/giu;

export function ingredientName(name: string): string {
  return name.replace(REPLACES_NOTE, ' ').replace(/\s+/g, ' ').trim() || name.trim();
}

/**
 * What an ingredient is for, after its name: "for the dough", "(for dusting)", "para la masa", "для теста", "לבצק",
 * "للعجين". It says where the ingredient goes, not what it is: "powdered allulose for the dough" is a keto sweetener,
 * not dough (flagged and repaired for nothing, 2 Dec 2026). Never the start of a name.
 */
const PURPOSE_NOTE =
  /(?<=\S)(?:\s*[,(\[]\s*|\s+)(?:for|to use for|used for|para|для|עבור|בשביל|להכנת|من اجل|من أجل|لاجل|لأجل)\s.*$|(?<=\S)\s+(?:ל|לה)בצק\S*|(?<=\S)\s+(?:لل|ل)عجين\S*/giu;

/** The name without what it is for, as the diet check reads it. */
export function withoutPurpose(name: string): string {
  return name.replace(PURPOSE_NOTE, ' ').replace(/\s+/g, ' ').trim() || name.trim();
}

/** Every rule the take breaks. An empty list means it passed. */
export function checkRemixTake(input: RemixRuleInput): RemixViolation[] {
  const { original, take, variant } = input;
  const violations: RemixViolation[] = [];
  const names = take.ingredients.map((i) => ingredientName(i.name)).filter(Boolean);
  const originalNames = original.ingredients.map((i) => i.name.trim()).filter(Boolean);

  // Sanity (PIN-186): the app writes the take over the recipe.
  if (names.length === 0) {
    return [{ rule: 'no_ingredients', detail: 'The ingredient list is empty.' }];
  }
  if (original.instructions.length > 0 && take.instructions.length === 0) {
    violations.push({ rule: 'no_steps', detail: 'The steps are missing.' });
  }
  // The original fried in "oil for frying" (no amount): the take may call it "canola oil" and still need no amount.
  const originalHasAmountlessOil = original.ingredients.some(
    (i) => !(i.quantity > 0) && !i.unit.trim() && OIL.test(i.name),
  );
  for (const ingredient of take.ingredients) {
    if (ingredient.quantity > 0 || NO_AMOUNT_UNIT.test(ingredient.unit)) continue;
    if (ingredient.unit.trim()) {
      violations.push({
        rule: 'bad_amount',
        ingredient: ingredient.name,
        detail: `"${ingredient.name}" has the unit "${ingredient.unit}" but no amount. Give it a real amount.`,
      });
    } else if (
      !NO_AMOUNT_UNIT.test(ingredient.name) &&
      !NO_AMOUNT_STAPLE.test(ingredientName(ingredient.name)) &&
      !(OIL.test(ingredient.name) && originalHasAmountlessOil) &&
      !matchesOriginal(ingredient.name, originalNames)
    ) {
      // An original "oil for frying" may stay without an amount; an ingredient the take added may not.
      violations.push({
        rule: 'bad_amount',
        ingredient: ingredient.name,
        detail: `"${ingredient.name}" was added with no amount. Give it a real amount and unit.`,
      });
    }
  }

  // Diet.
  if (variant) {
    const label = VARIANT_LABEL[variant];
    const seen = new Set<string>();
    for (const check of FORBIDDEN[variant] ?? []) {
      for (const name of check.find(names)) {
        // One line per ingredient: soy sauce is both soy and gluten for paleo.
        if (seen.has(name)) continue;
        // "fish-free Schezwan sauce" names what it lacks, not what it has (PIN-204), and "allulose for the dough"
        // names where it goes.
        if (check.find([withoutPurpose(withoutNegatedPhrases(name))]).length === 0) continue;
        seen.add(name);
        violations.push({
          rule: 'forbidden',
          ingredient: name,
          detail: `"${name}" is ${check.label}, which a ${label} recipe can't have. Replace it.`,
        });
      }
    }
    if (variant === 'kosher') {
      const meat = [...MEAT.find(names), ...POULTRY.find(names)];
      const dairy = DAIRY.find(names);
      if (meat.length > 0 && dairy.length > 0) {
        for (const name of dairy) {
          violations.push({
            rule: 'meat_with_dairy',
            ingredient: name,
            detail: `"${name}" is dairy, and a kosher dish never has dairy together with meat or poultry ("${meat[0]}"). Swap the dairy for a non-dairy version, or swap the meat.`,
          });
        }
      }
    }
    if (variant === 'high_protein') {
      const added = names.filter((name) => !matchesOriginal(name, originalNames));
      if (!added.some((name) => inGroup(name, foodGroup('protein')))) {
        violations.push({
          rule: 'no_new_protein',
          detail:
            'The protein only comes from more of what was already there. Add at least one new protein source that suits the dish (Greek yogurt, cottage cheese, eggs or egg whites, legumes, tofu, cheese, a protein-rich flour…).',
        });
      }
    }
  }

  // Allergies from the cook's note.
  const allergies = allergiesFromNote(input.instruction);
  if (allergies) {
    for (const hit of findAvoidMatches(names, allergies).allergies) {
      for (const name of hit.ingredients) {
        violations.push({
          rule: 'allergen',
          ingredient: name,
          detail: `"${name}" contains ${hit.item.replace('_', ' ')}, which the cook is allergic to. Replace it.`,
        });
      }
    }
  }

  // Faithfulness: what the take says it took out is gone.
  // Checked by the original's own name: the model may write "700 g chicken tenders" or just "chicken".
  const claimed = new Set<string>();
  for (const removed of take.removed ?? []) {
    claimedOriginals(removed, originalNames).forEach((name) => claimed.add(name));
  }
  for (const swap of take.key_swaps ?? []) {
    const old = swap.old?.trim() ?? '';
    // "chicken → more chicken" changes an amount; it doesn't claim the chicken is gone.
    if (!old) continue;
    for (const name of claimedOriginals(old, originalNames)) {
      if (!containsAll(tokens(swap.new ?? ''), tokens(name))) claimed.add(name);
    }
  }
  for (const removed of claimed) {
    const left = stillPresent(removed, names);
    // A changed amount ("1.5 cups flour" to "1 cup") is a real change that the model listed in the wrong place; the
    // false claim is the one where the ingredient is still there as it was.
    if (left && sameAmount(removed, left, original.ingredients, take.ingredients)) {
      violations.push({
        rule: 'removed_still_present',
        ingredient: left,
        detail: `The summary says "${removed}" was removed or swapped, but "${left}" is still in the ingredients. Either take it out (and out of the steps) or don't claim it.`,
      });
    }
  }

  if (sameRecipe(original, take)) {
    violations.push({ rule: 'unchanged', detail: 'The recipe is the same as the original. Make the changes the goal needs.' });
  }

  return dedupe(violations);
}

function dedupe(violations: RemixViolation[]): RemixViolation[] {
  const seen = new Set<string>();
  return violations.filter((v) => {
    const key = `${v.rule}|${v.ingredient ?? ''}|${v.detail}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The violations as a list for the repair prompt. */
export function describeViolations(violations: RemixViolation[]): string {
  return violations.map((v) => `- ${v.detail}`).join('\n');
}

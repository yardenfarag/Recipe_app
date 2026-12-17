// A copy of shared/lib/petFoods.ts for the Edge Functions, which cannot import shared/. Do not edit below the marker:
// copy it again instead. remixPetFoods_test.ts fails when the two differ.
import { foodMatcher, type RawDictionary } from './remixAvoidList.ts';

// --- petFoods ---
/**
 * Foods that are bad for dogs and cats (PIN-241), as word lists in the avoidList.ts format: a trailing * matches any
 * ending, Latin words also match their plural, `unless` cancels a match on the same words, `free` cancels the whole
 * ingredient, and Arabic words are written without "ال".
 *
 * A list can miss a food, so nothing found shows nothing: never "safe". Sources, what was left out and why, and what a
 * vet still has to confirm: docs/research/pet-foods-for-a-vet.md. Cases in five languages: petFoods.cases.json.
 */

export const PET_KEYS = ['dog', 'cat'] as const;

export type PetKey = (typeof PET_KEYS)[number];

type PetFood = RawDictionary & { pets: PetKey[] };

/** Says both are missing, in one phrase: "stock without onion or garlic". */
const NO_ONION_OR_GARLIC = `
  onion and garlic free, garlic and onion free, without onion or garlic, without garlic or onion, without onion and garlic,
  without garlic and onion, no onion or garlic, no garlic or onion, free of onion and garlic, free of garlic and onion,
  ללא בצל ושום, ללא שום ובצל, בלי בצל ושום, בלי שום ובצל, ללא בצל או שום, ללא שום או בצל,
  sin cebolla ni ajo, sin ajo ni cebolla, sin cebolla y ajo, sin ajo y cebolla,
  без лука и чеснока, без чеснока и лука, без лука или чеснока,
  بدون بصل وثوم, بدون ثوم وبصل, بدون بصل او ثوم, بدون ثوم او بصل, بدون بصل ولا ثوم
`;

const NO_ONION = `
  ${NO_ONION_OR_GARLIC}, onion free, no onion, without onion, ללא בצל, בלי בצל, sin cebolla, без лука, بدون بصل, خالي من بصل
`;
const NO_GARLIC = `
  ${NO_ONION_OR_GARLIC}, garlic free, no garlic, without garlic, ללא שום, בלי שום, sin ajo, без чеснока, بدون ثوم, خالي من ثوم
`;

/** Products made with both onion and garlic in their normal recipe. */
const MADE_WITH_ONION_AND_GARLIC = `
  worcestershire, curry paste, tikka masala, tikka paste, vindaloo paste, korma paste, guacamole, pico de gallo,
  tomato salsa, chunky salsa, jarred salsa, fresh salsa, mild salsa, medium salsa, hot salsa, red salsa, green salsa,
  mango salsa, corn salsa, pineapple salsa, salsa verde, salsa roja, salsa mexicana, salsa ranchera, salsa fresca,
  sofrito, soffritto, adobo, ranch dressing, ranch seasoning, ranch dip, ranch powder, taco seasoning,
  taco spice, taco mix, fajita seasoning, fajita mix, cajun seasoning, cajun spice, cajun spices, creole seasoning,
  jerk seasoning, jerk paste, jerk marinade, seasoned salt, seasoning salt, everything bagel, everything but the bagel,
  marinara, bolognese, mole sauce, mole paste, mole poblano, mole negro, falafel mix, kimchi, chili crisp, chilli crisp,
  ווסטרשייר, ווסטרשיר, ווסטרשר, וורצסטרשייר, וורצ'סטרשייר, ווסטשייר, ווסטר, משחת קארי, ממרח קארי, רוטב טיקה מסאלה, גוואקמולי,
  גואקמולי, סלסה, תבלין טאקו, תבלין פאהיטה, תבלין קייג'ון, תבלין קאג'ון, רוטב מרינרה, רוטב בולונז, תערובת פלאפל,
  קימצ'י, קימצי,
  salsa inglesa, worcester, pasta de curry, pasta tikka, sazonador para tacos, sazonador de tacos,
  sazonador para fajitas, sazonador cajun, sal sazonada, salsa bolonesa, recado negro,
  вустер*, ворчестер*, вустшир*, паст* карри, карри паст*, гуакамоле, сальса, сальсы, сальсу, сальсой,
  приправ* для тако, приправ* каджун*, каджунск* приправ*, маринара, болоньезе, кимчи,
  ورشستر*, وورشستر*, ورسستر*, وورسستر*, وورسيستر*, ورسيستر*, وورتشستر*, ورتشستر*, ووستر*, معجون كاري, معجون تيكا, جواكامولي,
  غواكامولي, جواكامول, غواكامول, صلصة سالسا, سالسا, بهارات تاكو, بهارات كاجون, تتبيلة رانش, صلصة رانش, صوص رانش, صلصة مارينارا, كيمتشي
`;

/** Products made with garlic in their normal recipe. */
const MADE_WITH_GARLIC = `
  pesto, aioli, hummus, houmous, houmus, humus, hommus, tzatziki, chimichurri, toum, skordalia, harissa, sriracha, zhug, zhoug, schug,
  skhug, boursin, romesco, baba ganoush, baba ghanoush, baba ganouj, caesar dressing, caesar salad dressing, arrabbiata,
  peri peri sauce, piri piri sauce, black bean garlic,
  פסטו, איולי, אאיולי, צזיקי, צ'זיקי, ג'אג'יקי, צ'ימיצ'ורי, צימיצ'ורי, אריסה, הריסה, סחוג, סריראצ'ה, סריראצה, סריראצ'ה, שרירצ'ה,
  ממרח חומוס, סלט חומוס, חומוס מוכן, מטבוחה, פלפלצ'ומה, פילפלצ'ומה, באבא גנוש, בבא גנוש, רוטב קיסר, רוטב ארביאטה,
  alioli, ajoaceite, ajoblanco, mojo picon, mojo verde, mojo rojo, salsa cesar, salsa arrabiata,
  песто, айоли, хумус*, хуммус*, хоммус*, цацики, дзадзики, тцацики, чимичурри, харисс*, шрирач*, сирач*, аджик*, сацебели,
  ткемали, сванск* сол*, соус* цезарь, баба гануш, бабагануш,
  بيستو, ايولي, حمص بطحينة, مسبحة, متبل, بابا غنوج, تزاتزيكي, زاتزيكي, تشيميتشوري, شيميشوري, هريسة, سريراتشا, سيراتشا,
  سيريراتشا, سحاوق, دقوس, صلصة سيزر, صوص سيزر, تتبيلة سيزر
`;

export const PET_FOODS = {
  onion: {
    pets: ['dog', 'cat'],
    terms: `
      onion, shallot, eschalot, echalote, scallion, leek, chive, ramp, calcot, cipollini, negi, mirepoix,
      בצל, בצלים, בצלי, בצלצל*, שאלוט, שאלוטים, שאלוטס, כרישה, כרישות, כרשה, כרשות, קפלוט, קפלוטים, פראסה, עירית,
      cebolla, cebollita, cebolleta, cebollin, cebollino, cebollon, chalota, chalote, escalonia, puerro, poro, porro,
      ajoporro, ajo porro, ciboulette,
      лук, лука, луком, луку, луке, луков*, лучок, шалот*, порей, порея, пореем, шнитт*, скорода,
      بصل, بصلة, بصلات, ببصل, شالوت, كراث, ثوم معمر,
      ${MADE_WITH_ONION_AND_GARLIC}
    `,
    // Onion seed is nigella. In Russian, a fennel bulb and a garlic bulb are "луковица".
    unless: `
      onion seed, pickling onion spice, семен* лука, луков* фенхел*, фенхел* луков*, луков* чеснок*,
      tikka masala powder, tikka masala spice
    `,
    free: NO_ONION,
  },
  garlic: {
    pets: ['dog', 'cat'],
    terms: `
      garlic, garlicky, ramson,
      שום, שומים,
      ajo, ajete, ajillo,
      чесно*, черемш*,
      ثوم*, بثوم, توم, تومة,
      ${MADE_WITH_ONION_AND_GARLIC}, ${MADE_WITH_GARLIC}
    `,
    // "לשום" is also "to put", and "שום דבר" is "nothing". "ajo porro" is a leek. "توم" is garlic in spoken Arabic, but also
    // the "tom" of tom yum. "מלח (לצזיקי)" and "ملح للدقوس" say what the salt is for.
    unless: `
      garlic press, לשום, שום דבר, שום תוספת, שום סוג, ajo porro, ajo puerro, ajo poro, ثوم معمر, توم يام, توم كا,
      לצזיקי, לפסטו, לסחוג, לאיולי, للدقوس, للبيستو,
      tikka masala powder, tikka masala spice
    `,
    free: NO_GARLIC,
  },
  chocolate: {
    pets: ['dog', 'cat'],
    // White chocolate stays in: it has almost no theobromine, but "chocolate" is what every owner is told.
    terms: `
      chocolate, chocolatey, choc, choco, cocoa, cacao, nutella, gianduja, brownie, mocha, oreo, kinder,
      bueno spread, bueno cream, bueno bar, chocolat, cioccolato, hot fudge, fudge sauce, mole sauce, mole paste, mole poblano, mole negro, m&m, snickers, toblerone,
      stracciatella, nesquik, ovomaltine,
      שוקולד*, שוקו, קקאו, נוטלה, אוראו, קינדר, בואנו, בראוניז, בראוני, מוקה, נסקוויק, מקופלת, ג'נדויה,
      chocolatina, nocilla,
      шоколад*, какао, нутелл*, орео, киндер*, паст* bueno, крем* bueno, брауни, мокко,
      شوكولا*, شوكلا*, شيكولا*, شكولا*, شوكالا*, كاكاو*, نوتيلا, اوريو, كيندر, براوني, موكا
    `,
    // Cocoa butter is the fat only. Chocolate mint is a herb. "Ganache" is left out of the terms: in real recipes it
    // only says what the butter or the cream is for, and the chocolate has its own line.
    unless: `
      cocoa butter, cacao butter, homemade bueno spread, chocolate mint leaf, chocolate mint leaves, chocolate mint sprig, chocolate pepper, chocolate habanero,
      חמאת קקאו, manteca de cacao, mantequilla de cacao, crema de cacahuate,
      масл* какао, какао масл*, زبدة كاكاو
    `,
    free: `chocolate free, cocoa free`,
  },
  coffee: {
    pets: ['dog', 'cat'],
    terms: `
      coffee, espresso, cappuccino, nescafe, cold brew, mocha, kahlua, tiramisu, caffeine, tea, matcha, earl grey,
      english breakfast, oolong, chai, kombucha, yerba mate, guarana, cola, coke, pepsi, energy drink, red bull,
      קפה, נסקפה, נס, אספרסו, קפוצ'ינו, טירמיסו, תה, מאצ'ה, מאצה, מאטצ'ה, מטצ'ה, צ'אי, קומבוצ'ה, קולה, משקה אנרגיה, קפאין, גוארנה,
      cafe, expreso, te, te matcha, refresco de cola, bebida energetica, cafeina,
      кофе, эспрессо, нескафе, капучино, тирамису, чай, чая, чаем, чаю, чайн* лист*, чайн* пакетик*, чайн* заварк*, матча,
      матчи, матчу, маття, комбуча, чайн* гриб*, кола, колы, колу, колой, энергетическ* напит*, кофеин*,
      قهوة, اسبريسو, اسبرسو, نسكافيه, كابتشينو, كابوتشينو, تيراميسو, بن مطحون, حبوب بن, شاي, ماتشا, كمبوتشا, كولا, بيبسي, متة,
      مشروب طاقة, كافيين
    `,
    // Herbal teas, spoons and cups as measures, brown sugar ("azúcar café"), tails ("cola de res"), and "te" as a
    // Spanish pronoun ("el que más te guste"). Arabic "white coffee" is orange blossom water.
    unless: `
      coffee filter, coffee creamer, coffee cup, coffee mug, coffee cake, coffee spoon, coffee grinder,
      herbal tea, herb tea, chamomile tea, camomile tea, mint tea, peppermint tea, spearmint tea, ginger tea,
      hibiscus tea, rooibos tea, rooibos chai, fruit tea, lemon balm tea, lemongrass tea, barley tea, buckwheat tea,
      sage tea, thyme tea, butterfly pea tea, tea tree, tea towel, tea spoon, tea cup, tea biscuit, tea cake, tea light,
      beef tea,
      תה צמחים, תה קמומיל, תה נענע, תה מנטה, תה ג'ינג'ר, תה זנגביל, תה רויבוס, תה היביסקוס, תה לימונית, תה לואיזה, תה זוטא,
      תה מרווה, תה פירות, כפית תה, כפיות תה, כף תה, כפית קפה, כפיות קפה, כוס קפה ריקה, מקפה, מסנן קפה, נס ציונה,
      azucar cafe, huevo cafe, arroz cafe, lenteja cafe, frijol cafe, mostaza cafe, cucharada cafe, cucharadita cafe,
      cucharadita de cafe, cucharada de cafe, cucharita de cafe, cuchara de cafe, filtro de cafe, color cafe, cafe de paris,
      a cafe, cucharadita de te, cucharada de te, cucharita de te, cuchara de te, te de manzanilla, te de menta,
      te de hierbabuena, te de jengibre, te de jamaica, te de hibisco, te de rooibos, te rooibos, te de hierbas,
      te de frutas, te de tila, te de limon, te gust*, te qued*, te apetec*, te prefier*, te hag*, te sobr*, te parezc*,
      que te, si te, no te, como te, cuando te, se te,
      cola de res, cola de vaca, cola de buey, cola de toro, cola de cerdo, cola de rape, cola de langosta, cola de langostino,
      cola de gamba, cola de camaron, cola de pescado, cola de merluza, cola de caballo, cola de cangrejo, sin cola,
      чай* ложк*, кофейн* ложк*, чайн* ложк*, травян* чай, ромашков* чай, мятн* чай, имбирн* чай, фруктов* чай,
      чай каркаде, чай ройбуш, иван чай, иван чая, травян* чая, ромашков* чая, мятн* чая,
      شاي اعشاب, شاي بابونج, شاي نعناع, شاي كركديه, شاي زنجبيل, شاي رويبوس, شاي فواكه, شاي ميرمية,
      ملعقة شاي, ملاعق شاي, معلقة شاي, ملعقة قهوة, ملاعق قهوة, معلقة قهوة, قهوة بيضاء
    `,
    free: `caffeine free, ללא קפאין, sin cafeina, без кофеина, بدون كافيين`,
  },
  grapes: {
    pets: ['dog', 'cat'],
    // Plain "currants" are dried Zante grapes. Black, red and white currants are another fruit (Ribes).
    terms: `
      grape, raisin, sultana, currant, zante, trail mix, mincemeat, fruit mince, panettone, verjuice, verjus,
      ענב, ענבים, ענבי, עינבים, צימוק, צימוקים, צימוקי, פנטונה,
      uva, uvita, pasa, pasita, corinto,
      виноград*, изюм*, кишмиш*, коринк*, султанк*, панеттоне,
      عنب, زبيب, كشمش, حصرم
    `,
    unless: `
      black currant, blackcurrant, red currant, white currant, pink currant, currant tomato, grape tomato,
      grape cherry tomato, grape or cherry tomato, grape seed oil, grapeseed oil, grape seed, grape leaf, grape leaves, grape vine leaf, grape vine leaves,
      grape vinegar, sea grape, beef mincemeat, lamb mincemeat, pork mincemeat,
      עגבניות ענב, עגבניות ענבים, עגבניית ענב, שמן זרעי ענבים, שמן גרעיני ענבים, שמן ענבים, זרעי ענבים, חרצני ענבים,
      עלי ענבים, חומץ ענבים,
      ciruela pasa, higo pasa, arandano pasa, tomate uva, tomate tipo uva, aceite de uva, semilla de uva, pepita de uva, hoja de uva,
      vinagre de uva, uva espina, uva crispa, uva de mar, pasa por, que pasa, se pasa,
      виноградн* лист*, лист* виноград*, виноградн* масл*, масл* виноградн*, масл* из виноградн* косточ*,
      виноградн* косточ*, косточ* виноград*, виноградн* уксус*, уксус* виноградн*, виноградн* улит*,
      виноградн* томат*, виноградн* помидор*, томат* виноградн*,
      ورق عنب, اوراق عنب, بذور عنب, بذر عنب, خل عنب, عنب ثعلب, عنب دب, طماطم عنب
    `,
  },
  macadamia: {
    // Only dogs have been reported ill; for cats it is a precaution.
    pets: ['dog', 'cat'],
    terms: `
      macadamia, מקדמיה, מקאדמיה, מקדמיות, макадами*, макадемия, макадемии, مكاديميا, ماكاديميا, ماكاداميا, مكاداميا, مكدميا
    `,
  },
  xylitol: {
    pets: ['dog', 'cat'],
    terms: `
      xylitol, birch sugar, birch bark extract, wood sugar, e967, e 967,
      קסיליטול, קסליטול, כסיליטול, סוכר ליבנה, סוכר לבנה,
      xilitol, azucar de abedul,
      ксилит*, березов* сахар*, сахар* березов*, е967,
      زيليتول, زايليتول, اكسيليتول, اكزيليتول, كسيليتول, سكر بتولا, سكر قضبان
    `,
  },
  alcohol: {
    pets: ['dog', 'cat'],
    terms: `
      alcohol, wine, beer, mirin, sake, rum, vodka, brandy, cognac, whiskey, whisky, bourbon, scotch whisky, tequila,
      mezcal, liqueur, liquor, kahlua, amaretto, disaronno, frangelico, limoncello, sambuca, chambord, sherry, marsala,
      vermouth, port wine, ruby port, tawny port, champagne, prosecco, sangria, shaoxing, shaohsing, soju, ale, stout,
      lager, guinness, hard cider, dry cider, grand marnier, cointreau, triple sec, curacao, baileys, irish cream,
      schnapps, kirsch, calvados, armagnac, grappa, pisco, cachaca, absinthe, campari, aperol, ouzo, arak, raki, gin,
      chardonnay, sauvignon, merlot, cabernet, riesling, pinot grigio, pinot noir, burgundy,
      creme de cassis, creme de menthe, creme de cacao, angostura,
      יין, יינות, בירה, וודקה, ודקה, רום, ברנדי, קוניאק, ויסקי, וויסקי, ליקר, מירין, סאקה, סאקי, ערק, עראק, שמפניה, קאווה, אמרטו, מרסלה, ורמוט,
      וורמוט, טקילה, ג'ין, קמפרי, אפרול, לימונצ'לו, אוזו, אלכוהול, קלואה, בייליס, פרוסקו, גרנד מרנייה, קואנטרו,
      vino, cerveza, ron, licor, conac, brandi, jerez, oporto, moscatel, cava, sidra, champan, champana, aguardiente, orujo, vermut,
      pacharan,
      вино, вина, вином, вину, вине, винн*, пив*, водк*, ром, рома, ромом, ромов*, коньяк*, бренди, виски, бурбон*, джин, джина,
      ликер*, херес*, мирин, саке, текил*, шампанск*, марсал*, мадер*, портвейн*, вермут*, амаретто, калуа, бейлис*,
      настойк*, наливк*, самогон*, сидр, сидра, спирт, спирта, алкогол*, шаосин*, просекко,
      نبيذ, خمر, بيرة, فودكا, روم, رم, براندي, كونياك, ويسكي, ليكيور, ليكور, ليكير, ميرين, ساكي, عرق, شمبانيا, تكيلا, تيكيلا, فيرموث,
      مارسالا, كحول, امارتو, اماريتو
    `,
    // Wine vinegar ("חומץ בן יין") has next to no alcohol left. "שמרי בירה" and the like are brewer's yeast, "אבן יין" and
    // "винный камень" are cream of tartar, and Arabic "عرق" is also a sprig or a stem.
    unless: `
      wine vinegar, wine vinaigrette, sherry vinegar, champagne vinegar, beer vinegar, sake vinegar, bourbon vanilla, vanilla bourbon, bourbon biscuit,
      ginger beer, ginger ale, root beer, rum extract, rum flavor, rum flavoring, rum flavour, rum flavouring, rum essence,
      brandy extract, mirin substitute, sugar alcohol, champagne mango, champagne grape, wine grape, beer yeast, for the sake,
      חומץ יין, חומץ בן יין, חומץ מיין, חומץ שמפניה, שמרי בירה, אבן יין, ענבי יין, תמצית רום,
      vinagre de vino, vinagre de jerez, vinagre de cava, vinagre de champan, vinagre de sidra, vinagre al jerez, vinagreta de vino,
      levadura de cerveza, esencia de ron, extracto de ron, cerveza de jengibre, cerveza de raiz, alcohol de azucar,
      винн* уксус*, уксус* винн*, винн* камен*, винн* камн*, пивн* дрожж*, дрожж* пивн*, ромов* эссенц*, эссенц* ромов*,
      ромов* ароматизатор*, бурбон* ванил*, ванил* бурбон*, имбирн* пив*, томат* рома, помидор* рома, рома томат*, рома помидор*, уксус* из сидра, уксус* из вина,
      خل نبيذ, خل خمر, خل شمبانيا, خميرة بيرة, خلاصة روم, نكهة روم, بيرة زنجبيل, جبنة روم, جبن روم, ديك روم,
      عرق سوس, عرق نعنع, عرق نعناع, عرق زعتر, عرق بقدونس, عرق ريحان, عرق كزبرة, عرق كرفس, عرق روزماري, عرق اكليل,
      عرق سلق, عرق بصل
    `,
    free: `
      non alcoholic, nonalcoholic, alcohol free, no alcohol, no added alcohol, without alcohol, dealcoholized,
      ללא אלכוהול, לא אלכוהולי, לא אלכוהולית, נטול אלכוהול, sin alcohol, безалкогольн*, без алкоголя, بدون كحول, خالي من كحول, خالية من كحول
    `,
  },
  // Merck puts this and cream of tartar with grapes, for the same suspected toxin (tartaric acid).
  tamarind: {
    pets: ['dog'],
    terms: `
      tamarind, תמרהינדי, תמר הינדי, תמר הודי, טמרינד, טמרינדי, tamarindo, тамаринд*, تمر هندي, تمرهندي, تمر هند
    `,
  },
  cream_of_tartar: {
    pets: ['dog'],
    terms: `
      cream of tartar, tartaric acid, potassium bitartrate,
      קרם טרטר, קרם אוף טרטר, אבן יין, חומצה טרטרית, חומצת טרטר,
      cremor tartaro, cremor tartar, crema de tartaro, crema tartara, crema tartaro, acido tartarico, bitartrato de potasio,
      винн* камен*, винн* камн*, кремортартар*, кремотартар*, винн* кислот*,
      كريم تارتار, كريمة تارتار, كريم تارتر, كريم طرطير, كريمة طرطير, ملح طرطير, حمض طرطريك
    `,
    unless: `salsa tartara`,
  },
} satisfies Record<string, PetFood>;

export type PetFoodKey = keyof typeof PET_FOODS;

export const PET_FOOD_KEYS = Object.keys(PET_FOODS) as PetFoodKey[];

/**
 * Bought products that often have onion or garlic, but not always: the cook is told to check the label, and a pet remix
 * has to name one without ("stock without onion or garlic").
 */
export const CHECK_LABEL_FOR_ONION_OR_GARLIC: RawDictionary = {
  terms: `
    stock, stock cube, stock pot, broth, bouillon, consomme, gravy, soup mix, soup powder, ketchup, catsup, bbq sauce, barbecue sauce,
    barbeque sauce, hoisin, teriyaki, gochujang, sambal, hot sauce, buffalo sauce, pasta sauce, pizza sauce, tomato sauce,
    enchilada sauce, curry sauce, seasoning, all purpose seasoning, steak seasoning, spice mix, spice blend, curry powder,
    sausage, chorizo, salami, pepperoni, meatball, stuffing mix, seasoned breadcrumb, baby food, salsa,
    אבקת מרק, ציר, קוביית מרק, קוביות מרק, מרק עוף, מרק בצל, קטשופ, רוטב ברביקיו, רוטב ברבקיו, טריאקי, הויסין, רוטב פיצה, רוטב עגבניות, תערובת תבלינים,
    תבלין גריל, תבלין לעוף, תבלין עוף, נקניק*, קבב, קציצות,
    caldo, cubito de caldo, pastilla de caldo, consome, sopa de sobre, catsup, salsa barbacoa, salsa bbq, salsa de tomate, salsa para pasta,
    salsa para pizza, sazonador, mezcla de especias, curry en polvo, salchicha, albondiga,
    бульон*, кетчуп*, соус* барбекю, барбекю соус*, терияки, хойсин, приправ*, смес* специй, колбас*, сосиск*, соус* для пасты, соус* для пиццы,
    томатн* соус*,
    مرق, مرقة, مكعب ماجي, مكعبات ماجي, ماجي, مكعب مرق, كاتشب, كاتشاب, كتشب, صلصة باربكيو, صوص باربكيو, ترياكي, هويسن, صلصة بيتزا, خلطة بهارات,
    بهارات دجاج, بهارات شاورما, سجق, نقانق
  `,
  // In Spanish "salsa" is any sauce.
  unless: `
    italian seasoning, salsa de soja, salsa de soya, salsa soja, salsa de pescado, salsa de ostra, salsa de champinon*,
    salsa de chocolate, salsa de caramelo, salsa de mostaza, salsa de yogur, salsa holandesa, salsa tartara, la salsa, una salsa, for seasoning, optional seasoning, poultry seasoning,
    итальянск* приправ*, caldo de coccion
  `,
  free: `${NO_ONION}, ${NO_GARLIC}`,
};

/** A food that is bad for a pet, and the ingredients it was found in, as the recipe writes them. */
export type PetFoodHit = { food: PetFoodKey; ingredients: string[] };

const matchers = new Map<PetFoodKey, (name: string) => boolean>();

function matcherOf(food: PetFoodKey): (name: string) => boolean {
  let matcher = matchers.get(food);
  if (!matcher) matchers.set(food, (matcher = foodMatcher(PET_FOODS[food])));
  return matcher;
}

function namesWhere(ingredientNames: string[], matches: (name: string) => boolean): string[] {
  return [...new Set(ingredientNames.map((name) => name.trim()).filter((name) => name && matches(name)))];
}

/** What in these ingredients is bad for this pet, in the order of the lists. */
export function findPetFoods(ingredientNames: string[], pet: PetKey): PetFoodHit[] {
  return PET_FOOD_KEYS.filter((food) => (PET_FOODS[food].pets as readonly PetKey[]).includes(pet)).flatMap((food) => {
    const ingredients = namesWhere(ingredientNames, matcherOf(food));
    return ingredients.length > 0 ? [{ food, ingredients }] : [];
  });
}

const oftenHasOnionOrGarlic = foodMatcher(CHECK_LABEL_FOR_ONION_OR_GARLIC);

/** The bought products among these that often have onion or garlic, without the ones already known to. */
export function findLabelsToCheck(ingredientNames: string[]): string[] {
  return namesWhere(
    ingredientNames,
    (name) => oftenHasOnionOrGarlic(name) && !matcherOf('onion')(name) && !matcherOf('garlic')(name),
  );
}

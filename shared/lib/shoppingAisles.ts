import { foodWords } from './ingredientSwaps';

export type ShoppingAisle =
  | 'produce'
  | 'dairy'
  | 'meat'
  | 'seafood'
  | 'bakery'
  | 'pantry'
  | 'frozen'
  | 'spices'
  | 'other';

export const SHOPPING_AISLE_ORDER: ShoppingAisle[] = [
  'produce',
  'dairy',
  'meat',
  'seafood',
  'bakery',
  'pantry',
  'frozen',
  'spices',
  'other',
];

/** Words to compare, in any script: vowel marks and the Arabic hamza ignored, English plurals singular. */
export function shoppingWords(text: string): string[] {
  return foodWords(text.normalize('NFKD').replace(/[\p{M}ـ]/gu, ''));
}

const HERBS =
  'oregano|thyme|rosemary|sage|bay leaf|bay leaves|marjoram|tarragon|אורגנו|טימין|קורנית|רוזמרין|מרווה|עלי דפנה|עלה דפנה|orégano|tomillo|romero|salvia|laurel|орегано|тимьян|чабрец|розмарин|шалфей|лавровый лист|أوريغانو|زعتر|إكليل الجبل|روزماري|ورق غار|ورق الغار';
const FRESH_HERBS =
  'herb|basil|parsley|cilantro|coriander|dill|mint|chive|עשבי תיבול|בזיליקום|פטרוזיליה|כוסברה|שמיר|נענע|עירית|albahaca|perejil|cilantro|eneldo|menta|hierbabuena|cebollino|hierbas|базилик|петрушка|петрушки|кинза|кинзы|укроп|укропа|мята|мяты|зелень|ريحان|بقدونس|كزبرة|شبت|نعناع|أعشاب';

/**
 * Where a shop keeps things, in the five languages of the app. The first rule with a word of the name in it decides,
 * so what something was made into comes before what it was made from: "chicken stock" is not meat, and "garlic powder"
 * is not a vegetable. Words are compared whole and side by side ("coconut milk").
 */
const RULES: [ShoppingAisle, string][] = [
  // ── Names that would mislead below ──
  ['dairy', 'unsalted butter|salted butter|butter unsalted|חמאה ללא מלח|חמאה לא מלוחה|חמאה מלוחה|mantequilla sin sal|mantequilla con sal|cream cheese|sour cream|cottage cheese|butter milk|buttermilk|гхи|сливочное масло|масло сливочное|сливочного масла|גבינת שמנת|queso crema|crema agria|suero de leche|جبنة كريمية|قشطة'],
  ['produce', 'green bean|string bean|broad bean sprout|bean sprout|sugar snap pea|snow pea|butternut squash|butter lettuce|שעועית ירוקה|נבטים|judías verdes|ejotes|стручковая фасоль|فاصوليا خضراء'],
  ['frozen', 'frozen|ice cream|sorbet|קפוא|קפואה|קפואים|קפואות|גלידה|congelado|congelada|congelados|congeladas|helado|замороженный|замороженная|замороженное|замороженные|мороженое|مجمد|مجمدة|مثلجات'],

  // ── Spices, also a mix of them, and everything in the little jars ──
  [
    'spices',
    'spice|seasoning|five spice|allspice|garam masala|za atar|zaatar|sumac|ras el hanout|תבלין|תבלינים|תיבול|תערובת תבלינים|גרם מסאלה|זעתר|סומק|ראס אל חנות|בהרט|especia|especias|condimento|condimentos|специи|специй|приправа|приправы|приправ|بهارات|توابل|سماق|غارام ماسالا',
  ],
  [
    'spices',
    'garlic powder|onion powder|ginger powder|ground ginger|ground coriander|coriander seed|mustard powder|mustard seed|fennel seed|celery seed|chili powder|chilli powder|chile powder|curry powder|chili flake|chilli flake|pepper flake|red pepper flake|אבקת שום|אבקת בצל|שום גבישי|בצל גבישי|ג׳ינג׳ר טחון|כוסברה טחונה|זרעי כוסברה|אבקת קארי|אבקת צ׳ילי|פתיתי צ׳ילי|צ׳ילי גרוס|ajo en polvo|cebolla en polvo|jengibre en polvo|jengibre molido|cilantro molido|curry en polvo|chile en polvo|hojuelas de chile|сушеный чеснок|чесночный порошок|луковый порошок|молотый имбирь|молотый кориандр|хлопья чили|بودرة ثوم|بودرة بصل|مسحوق الثوم|مسحوق البصل|مسحوق ثوم|مسحوق بصل|ثوم بودرة|بصل بودرة|زنجبيل مطحون|كزبرة مطحونة|كزبرة ناشفة|رقائق الفلفل|رقائق فلفل',
  ],
  [
    'spices',
    'salt|peppercorn|black pepper|white pepper|ground pepper|ground black pepper|sichuan pepper|szechuan pepper|cayenne|cayenne pepper|lemon pepper|מלח|פלפל שחור|פלפל לבן|פלפל קאיין|פלפל אנגלי|sal|pimienta|cayena|соль|соли|черный перец|черного перца|перец черный|молотый перец|белый перец|кайенский перец|душистый перец|перец горошком|ملح|فلفل أسود|فلفل أبيض',
  ],
  [
    'spices',
    'cumin|paprika|cinnamon|turmeric|nutmeg|clove powder|ground clove|whole clove|cardamom|saffron|curry|anise|star anise|caraway|כמון|פפריקה|קינמון|כורכום|אגוז מוסקט|ציפורן|הל|זעפרן|קארי|comino|pimentón|canela|cúrcuma|nuez moscada|clavo de olor|cardamomo|azafrán|зира|тмин|кумин|паприка|паприки|корица|корицы|куркума|куркумы|мускатный орех|гвоздика|кардамон|шафран|карри|كمون|بابريكا|قرفة|كركم|جوزة الطيب|قرنفل|هيل|زعفران|كاري',
  ],

  // ── Cupboard: what comes in a bottle, a can or a bag, whatever it is made from ──
  [
    'pantry',
    'stock|broth|bouillon|stock cube|vinegar|sauce|ketchup|mayonnaise|mayo|mustard|paste|puree|passata|pesto|extract|syrup|honey|jam|canned|tinned|crushed tomato|sun dried tomato|peanut butter|almond butter|coconut milk|coconut cream|almond milk|oat milk|soy milk|rice milk|condensed milk|evaporated milk|milk powder|powdered milk|baking powder|baking soda|bread crumb|breadcrumb|panko|cracker|pickled|apple juice|orange juice|marshmallow|matcha|espresso|cornmeal|barley|cooking spray|candy|מיץ תפוחים|מיץ תפוזים|מרשמלו|מאצ׳ה|אספרסו|גריסים|גריסי פנינה|סוכריות|עגבניות מרוסקות|ציר|מרק עוף|אבקת מרק|חומץ|רוטב|קטשופ|מיונז|חרדל|מחית|רסק|רסק עגבניות|פסטו|תמצית|סירופ|סילאן|דבש|ריבה|משומר|משומרת|משומרים|משומרות|שימורי|חמאת בוטנים|חמאת שקדים|חלב קוקוס|קרם קוקוס|חלב שקדים|חלב סויה|משקה סויה|משקה שקדים|משקה שיבולת שועל|חלב מרוכז|אבקת חלב|אבקת אפייה|סודה לשתייה|פירורי לחם|caldo|vinagre|salsa|mayonesa|mostaza|pasta de tomate|concentrado de tomate|tomate triturado|tomate frito|zumo de manzana|zumo de naranja|jugo de manzana|jugo de naranja|caramelos|nubes de azúcar|puré|extracto|sirope|jarabe|miel|mermelada|en lata|enlatado|enlatada|enlatados|mantequilla de maní|mantequilla de cacahuete|leche de coco|crema de coco|leche de almendras|leche de avena|leche de soja|leche condensada|leche evaporada|leche en polvo|polvo de hornear|levadura|bicarbonato|pan rallado|бульон|бульона|уксус|уксуса|соус|соуса|кетчуп|майонез|горчица|горчицы|паста томатная|томатная паста|томатной пасты|пюре|экстракт|сироп|мед|меда|варенье|консервированный|консервированная|консервированные|арахисовая паста|кокосовое молоко|кокосового молока|кокосовые сливки|миндальное молоко|овсяное молоко|соевое молоко|сгущенное молоко|сухое молоко|разрыхлитель|разрыхлителя|сода|соды|яблочный сок|апельсиновый сок|маршмеллоу|матча|матчи|эспрессо|леденцы|панировочные сухари|сухари|مرق|مرقة|خل|صلصة|صوص|كاتشب|مايونيز|خردل|معجون|معجون طماطم|بيوريه|خلاصة|شراب|عسل|مربى|معلب|معلبة|زبدة الفول السوداني|عصير تفاح|عصير برتقال|حليب جوز الهند|كريمة جوز الهند|حليب اللوز|حليب الصويا|حليب الشوفان|حليب مكثف|حليب بودرة|بيكنج بودر|مسحوق الخبز|بيكربونات|مارشميلو|الماتشا|ماتشا|الإسبريسو|إسبريسو|فتات الخبز|بقسماط',
  ],
  [
    'pantry',
    'oil|flour|sugar|rice|pasta|spaghetti|macaroni|penne|lasagna sheet|noodle|couscous|bulgur|quinoa|oat|cornstarch|starch|yeast|lentil|chickpea|garbanzo|bean|split pea|tahini|hummus|soy|maple|cocoa|chocolate|chocolate chip|vanilla|gelatin|nut|almond|walnut|pecan|cashew|pistachio|hazelnut|peanut|pine nut|sesame|sesame seed|chia|chia seed|sunflower seed|pumpkin seed|raisin|date|coconut|coconut flake|olive|caper|pickle|nori|tofu|coffee|tea|wine|beer|molasses|protein powder',
  ],
  [
    'pantry',
    'שמן|קמח|סוכר|אבקת סוכר|אורז|פסטה|ספגטי|מקרוני|פנה|אטריות|נודלס|קוסקוס|בורגול|קינואה|שיבולת שועל|קורנפלור|עמילן|שמרים|עדשים|חומוס|גרגירי חומוס|גרגרי חומוס|שעועית|טחינה|סויה|מייפל|קקאו|שוקולד|וניל|ג׳לטין|אגוזים|אגוזי מלך|פקאן|קשיו|שקדים|בוטנים|פיסטוקים|צנוברים|שומשום|צ׳יה|צימוקים|תמרים|קוקוס|זיתים|צלפים|מלפפון חמוץ|מלפפונים חמוצים|טופו|קפה|תה|יין|בירה|חלבה',
  ],
  [
    'pantry',
    'aceite|harina|azúcar|arroz|espaguetis|fideos|macarrones|cuscús|quinoa|avena|maicena|almidón|lentejas|garbanzos|frijoles|alubias|judías|tahini|soja|cacao|chocolate|vainilla|gelatina|nueces|almendras|anacardos|pistachos|avellanas|cacahuetes|maní|piñones|sésamo|ajonjolí|pasas|dátiles|coco|aceitunas|alcaparras|café|té|vino|cerveza',
  ],
  [
    'pantry',
    'масло|масла|мука|муки|сахар|сахара|сахарная пудра|рис|риса|паста|макароны|спагетти|лапша|кускус|булгур|киноа|овсянка|овсяные хлопья|крахмал|крахмала|дрожжи|дрожжей|чечевица|чечевицы|нут|нута|фасоль|фасоли|тахини|соевый|какао|шоколад|шоколада|ваниль|ванилин|желатин|орехи|орехов|грецкие орехи|миндаль|кешью|фисташки|фундук|арахис|кунжут|кунжута|изюм|изюма|финики|кокос|кокосовая стружка|оливки|маслины|каперсы|тофу|кофе|чай|вино|пиво',
  ],
  [
    'pantry',
    'زيت|دقيق|طحين|سكر|أرز|رز|معكرونة|باستا|سباغيتي|شعيرية|نودلز|كسكس|برغل|كينوا|شوفان|نشا|نشا الذرة|خميرة|عدس|حمص|فاصوليا|فول|طحينة|صويا|كاكاو|شوكولاتة|شوكولا|فانيليا|جيلاتين|مكسرات|جوز|لوز|كاجو|فستق|بندق|صنوبر|سمسم|زبيب|تمر|جوز الهند|زيتون|قهوة|شاي',
  ],

  // ── Fish and meat ──
  ['seafood', 'fish|salmon|tuna|shrimp|prawn|cod|anchovy|sea bass|tilapia|trout|halibut|calamari|squid|mussel|clam|crab|דג|דגים|סלמון|טונה|שרימפס|אנשובי|דניס|לברק|אמנון|פילה דג|pescado|salmón|atún|gambas|camarón|camarones|langostinos|bacalao|anchoas|calamares|mejillones|рыба|рыбы|лосось|лосося|семга|тунец|тунца|креветки|креветок|треска|анчоусы|кальмары|мидии|سمك|سلمون|تونة|روبيان|جمبري|قريدس|أنشوجة'],
  ['meat', 'chicken|beef|pork|lamb|turkey|bacon|sausage|steak|mince|minced meat|ground meat|ham|veal|duck|prosciutto|pancetta|guanciale|chorizo|salami|עוף|בקר|הודו|כבש|טלה|בשר|סטייק|פרגית|פרגיות|פרגיות עוף|נקניקיות|נקניק|נקניקיה|חזה עוף|שניצל|אנטריקוט|pollo|ternera|cerdo|cordero|pavo|tocino|beicon|panceta|salchicha|salchichas|jamón|carne|курица|курицы|куриное|куриная|куриные|куриный|говядина|говядины|свинина|свинины|баранина|индейка|индейки|бекон|бекона|колбаса|колбаски|ветчина|фарш|фарша|мясо|دجاج|دجاجة|لحم|لحمة|ديك رومي|غنم|ستيك|نقانق|سجق|صدر دجاج|صدور دجاج'],

  // ── Bread ──
  ['bakery', 'bread|bun|tortilla|pita|baguette|roll|sourdough|naan|bagel|croissant|brioche|toast|לחם|לחמניה|לחמנייה|לחמניות|לחמניית|פיתה|פיתות|חלה|טורטיה|טורטיות|בגט|באגט|לאפה|pan|panecillos|tortillas|baguete|barra de pan|хлеб|хлеба|булочка|булочки|лаваш|багет|тортилья|лепешки|خبز|خبز عربي|صمون|توست|تورتيلا|باغيت'],

  // ── Fridge ──
  ['dairy', 'milk|butter|cream|yogurt|yoghurt|cheese|parmesan|mozzarella|cheddar|feta|ricotta|mascarpone|halloumi|pecorino|gruyere|paneer|margarine|whipped cream|egg|egg yolk|egg white|ghee|kefir|labneh|חלב|חמאה|שמנת|יוגורט|גבינה|גבינת|פרמזן|מוצרלה|צ׳דר|פטה|בולגרית|ריקוטה|מסקרפונה|חלומי|ביצה|ביצים|חלמון|חלמונים|חלבון|חלבונים|לבנה|מרגרינה|קצפת|leche|margarina|mantequilla|crema|nata|yogur|queso|parmesano|huevo|huevos|yema|yemas|clara|claras|молоко|молока|сливки|сливок|сметана|маргарин|сметаны|йогурт|йогурта|сыр|сыра|творог|творога|кефир|пармезан|моцарелла|фета|яйцо|яйца|яиц|желток|желтки|белок|белки|حليب|لبن|زبدة|كريمة|زبادي|جبن|جبنة|بارميزان|موزاريلا|فيتا|بيض|بيضة|بيضات|صفار بيض|بياض بيض|لبنة'],

  // ── Vegetables and fruit ──
  ['produce', FRESH_HERBS],
  ['produce', 'onion|scallion|shallot|leek|garlic|ginger|ginger root|tomato|lemon|lime|orange|lettuce|arugula|rocket|spinach|kale|chard|carrot|celery|potato|sweet potato|avocado|cucumber|pepper|bell pepper|chili|chilli|chile|jalapeno|habanero|apple|banana|berry|strawberry|blueberry|raspberry|cranberry|cherry|grape|peach|pear|plum|mango|pineapple|melon|watermelon|pomegranate|fig|mushroom|zucchini|courgette|broccoli|cauliflower|cabbage|eggplant|aubergine|corn|pea|beet|beetroot|radish|pumpkin|squash|asparagus|fennel|artichoke|okra|turnip|lemongrass|salad|salad green'],
  ['produce', 'בצל|בצלים|בצלצל|שאלוט|כרישה|שום|ג׳ינג׳ר|גינגר|עגבנייה|עגבניה|עגבניות|עגבניות שרי|לימון|לימונים|ליים|תפוז|תפוזים|חסה|רוקט|תרד|קייל|מנגולד|גזר|גזרים|סלרי|תפוח|תפוחים|תפוחי אדמה|תפוח אדמה|בטטה|בטטות|אבוקדו|מלפפון|מלפפונים|פלפל|פלפלים|צ׳ילי|בננה|בננות|תות|תותים|אוכמניות|פטל|ענבים|אפרסק|אגס|מנגו|אננס|אבטיח|מלון|רימון|פטריות|קישוא|קישואים|זוקיני|ברוקולי|כרובית|כרוב|חציל|חצילים|תירס|אפונה|סלק|צנונית|דלעת|דלורית|אספרגוס|שומר|ארטישוק'],
  ['produce', 'cebolla|cebollas|cebolleta|chalota|puerro|ajo|ajos|jengibre|tomate|tomates|jitomate|limón|limones|lima|naranja|naranjas|lechuga|rúcula|espinaca|espinacas|zanahoria|zanahorias|apio|patata|patatas|papa|papas|batata|boniato|camote|aguacate|aguacates|pepino|pepinos|pimiento|pimientos|chile|chiles|manzana|manzanas|plátano|plátanos|fresa|fresas|arándanos|frambuesas|uvas|melocotón|pera|mango|piña|sandía|melón|granada|champiñón|champiñones|setas|calabacín|calabacines|brócoli|coliflor|repollo|col|berenjena|berenjenas|maíz|guisantes|remolacha|rábano|calabaza|espárragos|hinojo|alcachofa'],
  ['produce', 'лук|лука|луковица|шалот|порей|чеснок|чеснока|имбирь|имбиря|помидор|помидоры|помидоров|томаты|черри|лимон|лимона|лимоны|лайм|лайма|апельсин|апельсины|салат|руккола|шпинат|шпината|морковь|моркови|морковка|сельдерей|картофель|картофеля|картошка|батат|авокадо|огурец|огурцы|огурца|перец|перца|чили|яблоко|яблоки|яблока|банан|бананы|банана|клубника|клубники|черника|малина|виноград|персик|груша|манго|ананас|арбуз|дыня|гранат|грибы|грибов|шампиньоны|шампиньонов|кабачок|кабачки|цукини|брокколи|цветная капуста|капуста|капусты|баклажан|баклажаны|кукуруза|горошек|свекла|свеклы|редис|тыква|тыквы|спаржа|фенхель'],
  ['produce', 'بصل|بصلة|كراث|ثوم|زنجبيل|طماطم|بندورة|ليمون|ليمونة|لايم|برتقال|خس|جرجير|سبانخ|جزر|جزرة|كرفس|بطاطس|بطاطا|أفوكادو|خيار|فلفل|شطة|تفاح|تفاحة|موز|موزة|فراولة|توت|عنب|خوخ|كمثرى|مانجو|أناناس|بطيخ|رمان|فطر|كوسا|كوسة|بروكلي|قرنبيط|ملفوف|باذنجان|ذرة|بازلاء|شمندر|فجل|قرع|يقطين|هليون'],
  // "Garlic cloves" has been found by now.
  ['spices', 'clove'],
];

const DRIED = 'dried|dry|מיובש|מיובשת|מיובשים|מיובשות|יבש|יבשה|יבשים|seco|seca|secos|secas|сушеный|сушеная|сушеное|сушеные|مجفف|مجففة|يابس|ناشف';
const FRESH = 'fresh|טרי|טרייה|טריה|טריים|טריות|fresco|fresca|frescos|frescas|свежий|свежая|свежее|свежие|طازج|طازجة';

/** " chili flake ": spaces at both ends, so a phrase is found whole. */
const phrase = (text: string) => ` ${shoppingWords(text).join(' ')} `;
const phrases = (list: string) => [...new Set(list.split('|').map(phrase))];
const BY_RULE = RULES.map(([aisle, list]) => ({ aisle, words: phrases(list) }));
const WORDS = { herbs: phrases(HERBS), freshHerbs: phrases(FRESH_HERBS), dried: phrases(DRIED), fresh: phrases(FRESH) };

const cache = new Map<string, ShoppingAisle>();

function findAisle(name: string): ShoppingAisle {
  const text = phrase(name);
  const has = (words: string[]) => words.some((word) => text.includes(word));
  if (has(WORDS.dried)) {
    if (has(WORDS.herbs) || has(WORDS.freshHerbs)) return 'spices';
    const aisle = BY_RULE.find((rule) => has(rule.words))?.aisle ?? 'pantry';
    return aisle === 'produce' ? 'pantry' : aisle;
  }
  if (has(WORDS.herbs)) return has(WORDS.fresh) ? 'produce' : 'spices';
  return BY_RULE.find((rule) => has(rule.words))?.aisle ?? 'other';
}

export function shoppingAisleForName(name: string): ShoppingAisle {
  let aisle = cache.get(name);
  if (!aisle) {
    aisle = findAisle(name);
    if (cache.size > 2000) cache.clear();
    cache.set(name, aisle);
  }
  return aisle;
}

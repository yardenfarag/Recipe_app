/**
 * What the shopping list knows about food (PIN-257, ADR 057): which names mean the same thing in a shop, in all five
 * languages, and which words only say how to prepare it. All of it is a list on purpose. A name that isn't here is
 * only ever the same as itself, so the worst that happens is one line too many.
 *
 * Adding a food: two names go together only if a shopper would put the same thing in the basket.
 */

/** Names are separated by "|", any case, singular or plural, as recipes write them. */
type FoodEntry = {
  names: string;
  /**
   * Sold whole and prepared at home, so words like "minced" or "diced" around it never mean another product.
   * Not for tomatoes: chopped ones come in a can.
   */
  fresh?: true;
  /** "Large" and "small" don't change what you buy. */
  sized?: true;
  /** A loose name: it goes with one of these when exactly one of them is on the list ("salt" with "fine sea salt"). */
  looseFor?: string[];
  /** Kinds of the same thing: they stay apart, and the list offers to put them together ("onion", "red onion"). */
  family?: string;
};

export const FOODS: Record<string, FoodEntry> = {
  // ── Salt and pepper ──
  salt: {
    names: 'salt|מלח|sal|соль|ملح',
    looseFor: ['fine sea salt', 'sea salt', 'table salt', 'kosher salt', 'coarse salt', 'flaky salt'],
    family: 'salt',
  },
  'table salt': { names: 'table salt|מלח שולחן|מלח דק|sal de mesa|sal fina|поваренная соль|мелкая соль|ملح طعام|ملح ناعم', family: 'salt' },
  'fine sea salt': {
    names:
      'fine sea salt|finely ground sea salt|fine-grain sea salt|מלח ים דק|מלח ים טחון דק|sal marina fina|sal de mar fina|мелкая морская соль|морская соль мелкого помола|ملح بحري ناعم|ملح البحر الناعم',
    family: 'salt',
  },
  'sea salt': { names: 'sea salt|מלח ים|sal marina|sal de mar|морская соль|ملح بحري|ملح البحر', family: 'salt' },
  'kosher salt': { names: 'kosher salt|מלח כשר|sal kosher|кошерная соль|ملح كوشر', family: 'salt' },
  'coarse salt': { names: 'coarse salt|מלח גס|sal gruesa|sal gorda|крупная соль|ملح خشن', family: 'salt' },
  'flaky salt': {
    names: 'flaky salt|flaky sea salt|sea salt flakes|flaked sea salt|פתיתי מלח ים|פתיתי מלח|sal en escamas|sal marina en escamas|escamas de sal|хлопья морской соли|رقائق ملح البحر|رقائق الملح',
    family: 'salt',
  },
  // Only with a spoon, a pinch or "to taste": "1 pepper" is a vegetable. See `spicePepper` in foodName.ts.
  'pepper (spice)': { names: 'pimienta', looseFor: ['black pepper'], family: 'pepper' },
  'black pepper': {
    names:
      'black pepper|ground black pepper|black ground pepper|freshly ground black pepper|fresh ground black pepper|freshly cracked black pepper|cracked black pepper|ground pepper|freshly ground pepper|פלפל שחור|פלפל שחור טחון|פלפל שחור גרוס|פלפל שחור גרוס טרי|פלפל שחור טחון טרי|pimienta negra|pimienta negra molida|pimienta negra recién molida|pimienta molida|черный перец|черный молотый перец|молотый черный перец|свежемолотый черный перец|перец черный молотый|فلفل أسود|فلفل أسود مطحون|فلفل أسود مطحون طازج',
    family: 'pepper',
  },

  // ── Onions and garlic ──
  onion: { names: 'onion|onions|בצל|בצלים|cebolla|cebollas|лук|репчатый лук|лук репчатый|луковица|луковицы|بصل|بصلة|بصلات', fresh: true, sized: true, family: 'onion' },
  'yellow onion': { names: 'yellow onion|brown onion|בצל צהוב|cebolla amarilla|желтый лук|بصل أصفر', fresh: true, sized: true, family: 'onion' },
  'white onion': { names: 'white onion|בצל לבן|cebolla blanca|белый лук|بصل أبيض', fresh: true, sized: true, family: 'onion' },
  'red onion': { names: 'red onion|purple onion|בצל סגול|בצל אדום|בצלים סגולים|cebolla roja|cebolla morada|красный лук|красная луковица|بصل أحمر|بصلة حمراء', fresh: true, sized: true, family: 'onion' },
  'green onion': { names: 'green onion|scallion|spring onion|בצל ירוק|cebolla verde|cebolla de verdeo|зеленый лук|лук зеленый|بصل أخضر', fresh: true, sized: true },
  shallot: { names: 'shallot|בצלצל שאלוט|שאלוט|בצלי שאלוט|chalota|chalote|лук-шалот|шалот|كراث أندلسي', fresh: true, sized: true },
  leek: { names: 'leek|כרישה|puerro|лук-порей|порей|كراث', fresh: true, sized: true },
  garlic: {
    names: 'garlic|garlic clove|clove garlic|clove of garlic|שום|שן שום|שיני שום|ajo|ajos|diente de ajo|dientes de ajo|чеснок|зубчик чеснока|зубчики чеснока|зубчика чеснока|зубчиков чеснока|ثوم|فص ثوم|فصوص ثوم|فصوص الثوم',
    fresh: true,
    sized: true,
  },
  ginger: { names: 'ginger|ginger root|ג׳ינג׳ר|גינגר|שורש ג׳ינג׳ר|jengibre|имбирь|корень имбиря|زنجبيل' },
  'fresh ginger': { names: 'fresh ginger|fresh ginger root|ג׳ינג׳ר טרי|שורש ג׳ינג׳ר טרי|jengibre fresco|свежий имбирь|زنجبيل طازج', fresh: true },

  // ── Vegetables ──
  tomato: { names: 'tomato|tomatoes|עגבנייה|עגבניה|עגבניות|tomate|tomates|jitomate|помидор|помидоры|помидора|томаты|طماطم|بندورة|حبة طماطم', sized: true },
  'cherry tomato': { names: 'cherry tomato|cherry tomatoes|עגבניות שרי|עגבניית שרי|tomate cherry|tomates cherry|помидоры черри|طماطم كرزية', fresh: true },
  cucumber: { names: 'cucumber|מלפפון|מלפפונים|pepino|pepinos|огурец|огурцы|خيار', fresh: true, sized: true },
  carrot: { names: 'carrot|carrots|גזר|גזרים|zanahoria|zanahorias|морковь|моркови|морковка|جزر|جزرة', fresh: true, sized: true },
  potato: { names: 'potato|potatoes|תפוח אדמה|תפוחי אדמה|patata|patatas|papa|papas|картофель|картошка|картофелина|بطاطس|بطاطا', fresh: true, sized: true },
  'sweet potato': { names: 'sweet potato|sweet potatoes|בטטה|בטטות|batata|boniato|camote|батат|بطاطا حلوة', fresh: true, sized: true },
  celery: { names: 'celery|celery stalk|celery stick|celery rib|rib of celery|stalk of celery|סלרי|גבעולי סלרי|apio|tallo de apio|сельдерей|كرفس', fresh: true, sized: true },
  zucchini: { names: 'zucchini|courgette|קישוא|קישואים|זוקיני|calabacín|calabacines|кабачок|кабачки|цукини|كوسا|كوسة', fresh: true, sized: true },
  eggplant: { names: 'eggplant|aubergine|חציל|חצילים|berenjena|berenjenas|баклажан|баклажаны|باذنجان', fresh: true, sized: true },
  'bell pepper': { names: 'bell pepper|bell peppers|sweet pepper|פלפל מתוק|pimiento|pimiento morrón|болгарский перец|сладкий перец|перец болгарский|فلفل حلو|فلفل رومي', fresh: true, sized: true, family: 'bell pepper' },
  'red bell pepper': { names: 'red bell pepper|פלפל אדום מתוק|pimiento rojo|красный болгарский перец|красный сладкий перец|فلفل حلو أحمر|فلفل رومي أحمر', fresh: true, sized: true, family: 'bell pepper' },
  'green bell pepper': { names: 'green bell pepper|pimiento verde|зеленый болгарский перец|فلفل رومي أخضر', fresh: true, sized: true, family: 'bell pepper' },
  'yellow bell pepper': { names: 'yellow bell pepper|pimiento amarillo|желтый болгарский перец|فلفل رومي أصفر', fresh: true, sized: true, family: 'bell pepper' },
  mushroom: { names: 'mushroom|mushrooms|פטריות|פטרייה|champiñón|champiñones|шампиньоны|грибы|فطر', fresh: true },
  cabbage: { names: 'cabbage|כרוב|repollo|капуста|ملفوف', fresh: true, sized: true },
  broccoli: { names: 'broccoli|ברוקולי|brócoli|брокколи|بروكلي', fresh: true },
  cauliflower: { names: 'cauliflower|כרובית|coliflor|цветная капуста|قرنبيط', fresh: true, sized: true },
  avocado: { names: 'avocado|אבוקדו|aguacate|palta|авокадо|أفوكادو', fresh: true, sized: true },

  // ── Fruit and herbs ──
  lemon: { names: 'lemon|lemons|lemon wedge|lemon slice|לימון|לימונים|limón|limones|лимон|лимоны|лимона|ليمون|ليمونة', fresh: true, sized: true },
  lime: { names: 'lime|limes|lime wedge|lime slice|ליים|лайм|лаймы', fresh: true, sized: true },
  orange: { names: 'orange|oranges|תפוז|תפוזים|naranja|naranjas|апельсин|апельсины|برتقال|برتقالة', fresh: true, sized: true },
  apple: { names: 'apple|apples|תפוח|תפוחים|תפוח עץ|תפוחי עץ|manzana|manzanas|яблоко|яблоки|яблока|تفاح|تفاحة', fresh: true, sized: true },
  banana: { names: 'banana|bananas|בננה|בננות|plátano|plátanos|банан|бананы|موز|موزة', fresh: true, sized: true },
  // Bare names can mean the dried herb too, so "fresh parsley" and "parsley" are kinds, not one thing.
  parsley: { names: 'parsley|parsley leaves|פטרוזיליה|עלי פטרוזיליה|perejil|петрушка|بقدونس', fresh: true },
  cilantro: { names: 'cilantro|cilantro leaves|coriander leaves|עלי כוסברה|hojas de cilantro|листья кориандра|кинза|كزبرة خضراء', fresh: true },
  dill: { names: 'dill|שמיר|eneldo|укроп|شبت', fresh: true },
  mint: { names: 'mint|mint leaves|נענע|עלי נענע|menta|hierbabuena|мята|листья мяты|نعناع|أوراق نعناع', fresh: true },
  basil: { names: 'basil|basil leaves|בזיליקום|עלי בזיליקום|albahaca|hojas de albahaca|базилик|листья базилика|ريحان|أوراق ريحان', fresh: true },

  // ── Dairy and eggs ──
  egg: { names: 'egg|eggs|ביצה|ביצים|huevo|huevos|яйцо|яйца|яиц|بيض|بيضة|بيضات', sized: true },
  milk: { names: 'milk|חלב|leche|молоко|حليب', family: 'milk' },
  'whole milk': { names: 'whole milk|full-fat milk|full cream milk|חלב מלא|חלב 3%|leche entera|цельное молоко|حليب كامل الدسم', family: 'milk' },
  butter: { names: 'butter|חמאה|mantequilla|сливочное масло|масло сливочное|زبدة', looseFor: ['unsalted butter', 'salted butter'], family: 'butter' },
  'unsalted butter': { names: 'unsalted butter|חמאה ללא מלח|חמאה לא מלוחה|mantequilla sin sal|несоленое сливочное масло|زبدة غير مملحة', family: 'butter' },
  'salted butter': { names: 'salted butter|חמאה מלוחה|mantequilla con sal|соленое сливочное масло|زبدة مملحة', family: 'butter' },
  'heavy cream': { names: 'heavy cream|heavy whipping cream|שמנת מתוקה|שמנת להקצפה|nata para montar|crema para batir|жирные сливки|сливки для взбивания|كريمة الخفق|كريمة خفق' },

  // ── Oil, flour, sugar, baking ──
  'olive oil': { names: 'olive oil|שמן זית|aceite de oliva|оливковое масло|زيت زيتون|زيت الزيتون', looseFor: ['extra virgin olive oil'], family: 'olive oil' },
  'extra virgin olive oil': {
    names: 'extra virgin olive oil|extra-virgin olive oil|evoo|שמן זית כתית מעולה|שמן זית כתית|aceite de oliva virgen extra|aceite de oliva extra virgen|оливковое масло extra virgin|оливковое масло экстра вирджин|زيت زيتون بكر ممتاز',
    family: 'olive oil',
  },
  flour: { names: 'flour|wheat flour|קמח|קמח חיטה|harina|harina de trigo|мука|пшеничная мука|دقيق|طحين|دقيق القمح', looseFor: ['all-purpose flour'], family: 'flour' },
  'all-purpose flour': { names: 'all-purpose flour|all purpose flour|ap flour|plain flour|קמח רב תכליתי|קמח רב-תכליתי|קמח לבן רגיל|harina para todo uso|harina de uso general|мука общего назначения|دقيق لجميع الأغراض|دقيق متعدد الاستعمالات|طحين متعدد الاستعمالات', family: 'flour' },
  sugar: { names: 'sugar|סוכר|azúcar|сахар|سكر', looseFor: ['white sugar'], family: 'sugar' },
  'white sugar': { names: 'white sugar|granulated sugar|white granulated sugar|granulated white sugar|סוכר לבן|azúcar blanco|azúcar blanca|azúcar granulada|белый сахар|سكر أبيض', family: 'sugar' },
  'caster sugar': { names: 'caster sugar|castor sugar|superfine sugar' },
  'brown sugar': { names: 'brown sugar|סוכר חום|azúcar moreno|azúcar morena|коричневый сахар|سكر بني' },
  'powdered sugar': { names: 'powdered sugar|confectioners sugar|confectioners’ sugar|icing sugar|אבקת סוכר|azúcar glas|azúcar glass|azúcar impalpable|сахарная пудра|سكر بودرة' },
  'baking soda': { names: 'baking soda|bicarbonate of soda|סודה לשתייה|bicarbonato de sodio|пищевая сода|بيكربونات الصوديوم|بيكربونات الصودا' },
  'baking powder': { names: 'baking powder|אבקת אפייה|polvo de hornear|levadura química|разрыхлитель|بيكنج بودر|مسحوق الخبز' },
  cornstarch: { names: 'cornstarch|corn starch|קורנפלור|עמילן תירס|maicena|almidón de maíz|fécula de maíz|кукурузный крахмал|نشا الذرة' },
  'vanilla extract': { names: 'vanilla extract|תמצית וניל|extracto de vainilla|ванильный экстракт|خلاصة الفانيليا|خلاصة فانيليا' },
  chickpeas: { names: 'chickpea|chickpeas|garbanzo bean|garbanzo beans|garbanzos|חומוס גרגרים|גרגירי חומוס|גרגרי חומוס|нут|حمص' },
  'red lentils': { names: 'red lentils|red lentil|עדשים אדומות|עדשים כתומות|lentejas rojas|красная чечевица|عدس أحمر' },
  'coconut milk': { names: 'coconut milk|חלב קוקוס|leche de coco|кокосовое молоко|حليب جوز الهند' },
};

/** Cuts and states anyone does at home, whatever the food is. Enough on their own to be left out of the name. */
export const PREP_WORDS = [
  // English
  'chopped|diced|cubed|halved|quartered|trimmed|melted|softened|beaten|whisked|sifted|cooled|chilled|cold|warm|lukewarm|warmed|divided|torn|julienned|washed|rinsed|scrubbed|crumbled',
  'cut',
  'temperature|taste|garnish|serving|serve|dusting|greasing|brushing|drizzling|sprinkling|decoration|decorate|topping|rolling|coat|coating|optional|needed|more',
  // Hebrew
  'חתוך|חתוכה|חתוכים|חתוכות|לקוביות|לרצועות|לטבעות|לרבעים|לחצאים|לחתיכות|לחתיכה|חצוי|חצויה|חצויים|חצויות',
  'מומס|מומסת|מרוכך|מרוככת|מרוככים|טרוף|טרופה|טרופות|מנופה|שטוף|שטופה|שטופים|שטופות|מפורר|מפוררת|קר|קרה|קרים|קרות|פושר|פושרת|פושרים',
  'בטמפרטורת|הטעם|טעם|להגשה|לקישוט|לעיטור|לפיזור|לתוספת|חובה|אופציונלי|אופציונלית|הצורך|לציפוי|לשימון',
  // Spanish
  'troceado|troceada|troceados|troceadas|cortado|cortada|cortados|cortadas|juliana',
  'derretido|derretida|ablandado|ablandada|batido|batida|batidos|tamizado|tamizada|lavado|lavada|lavados|lavadas|enjuagado|enjuagada|frío|fría|tibio|tibia|temperatura|gusto|decorar|servir|adornar|opcional|espolvorear|engrasar',
  // Russian
  'нарезанный|нарезанная|нарезанное|нарезанные|нарезать|порезанный|порезанная|порезанные|кубиками|кольцами|полукольцами|соломкой|полосками|кусочками|пополам',
  'растопленное|размягченное|мягкое|взбитые|взбитое|просеянная|промытый|промытая|промытые|холодное|холодная|теплая|теплое|температуры|вкусу|украшения|подачи|посыпки|желанию|необходимости|смазывания',
  // Arabic
  'مقطع|مقطعة|مقطعه|مذاب|مذابة|ذائبة|مخفوق|منخول|مغسول|مغسولة|مفتت|بارد|باردة|دافئ|دافئة|حرارة|الذوق|الرغبة|الحاجة|للتزيين|للتقديم|للرش|للدهن|اختياري|اختيارية',
];

/** The same, but on other foods these name another product ("minced beef", "sliced almonds", "peeled shrimp"). */
export const FRESH_PREP_WORDS = [
  'minced|crushed|sliced|grated|shredded|pressed|peeled|cored|seeded|deseeded|mashed|smashed|zested|juiced|finely|thinly|roughly|coarsely|freshly',
  'קצוץ|קצוצה|קצוצים|קצוצות|כתוש|כתושה|כתושים|כתושות|פרוס|פרוסה|פרוסים|פרוסות|לפרוסות|מגורד|מגורדת|מגורר|מגוררת|מגוררים|קלוף|קלופה|קלופים|קלופות|סחוט|סחוטה|מעוך|מעוכה|מעוכות',
  'picado|picada|picados|picadas|rallado|rallada|rallados|ralladas|machacado|machacada|machacados|machacadas|triturado|triturada|triturados|laminado|laminada|pelado|pelada|pelados|peladas|exprimido|exprimida',
  'тертый|тертая|тертое|тертые|натертый|натертая|рубленый|рубленая|рубленые|давленый|давленые|раздавленный|раздавленные|очищенный|очищенная|очищенные|ломтиками|дольками|измельченный|измельченная|измельченное|измельченные|мелко|крупно|тонко',
  'مفروم|مفرومة|مبشور|مبشورة|مهروس|مهروسة|مقشر|مقشرة|مقشور|معصور',
];

/** What is taken off or made of a food sold whole. Only after a comma: "lemon juice" is not a lemon. */
export const FRESH_PREP_NOUNS = [
  'slice|seed|core|stem|membrane|removed|zest|juice|גרעינים|זרעים|לפרוסות|semillas|rodajas|láminas|cubos|cubitos|dados|tiras|семян|شرائح|مكعبات|البذور',
];

/** Small words that may stand between the ones above, and mean nothing alone. */
export const PREP_FILLERS = [
  'and|or|then|into|in|to|for|at|as|a|an|the|of|on|with|if|plus|extra|lightly|finely|thinly|roughly|coarsely|freshly|very|thin|thick|small|medium|large|room|size|sized|piece|inch|cm|mm|end|lengthwise|crosswise|diagonally|cube|chunk|strip|wedge|bite|matchstick|ring|halve|half|quarter',
  'ו|או|ל|עם|לפי|לא|ללא|בלי|דק|דקה|דקים|דקות|גס|גסה|גסות|קטנות|קטנים|גדולות|גדולים|החדר|חדר|עוד|קצת|מעל|מעט|היטב|גודל|במידת|קוביות|רצועות',
  'y|o|en|a|al|el|la|por|para|de|del|sin|con|un|una|muy|finamente|fino|fina|finos|finas|grueso|gruesa|pequeño|pequeños|pequeñas|ambiente|ligeramente|poco|más|trozo|trozos|mitad|mitades|cuartos',
  'и|или|на|в|по|для|мелко|крупно|тонко|комнатной|без|слегка|небольшими|маленькими|тонкими|при|еще|немного|кубики|от',
  'و|أو|إلى|في|على|حسب|ناعم|ناعما|ناعمة|خشن|بدون|منزوع|منزوعة|درجة|بدرجة|الغرفة|صغيرة|كبيرة|رفيعة|عند|قليل|المزيد|من|قطع|شرائط|أنصاف|أرباع',
];

/** What can start a few words about use, at the end of a name without a comma: "salt to taste". */
export const USE_STARTERS = [
  'to|for|as|plus|לפי|להגשה|לקישוט|לעיטור|לפיזור|לתוספת|לציפוי|לשימון|al|a|para|по|для|при|حسب|للتزيين|للتقديم|للرش|للدهن|عند',
];

export const SIZE_WORDS = [
  'small|medium|large|big|medium-sized|extra|xl|קטן|קטנה|קטנים|קטנות|בינוני|בינונית|בינוניים|בינוניות|גדול|גדולה|גדולים|גדולות|pequeño|pequeña|pequeños|pequeñas|mediano|mediana|medianos|medianas|grande|grandes',
  'маленький|маленькая|маленькие|небольшой|небольшая|средний|средняя|средние|большой|большая|большие|крупный|крупная|крупное|крупные|صغير|صغيرة|متوسط|متوسطة|كبير|كبيرة',
];

export const FRESH_WORDS = ['fresh|טרי|טרייה|טריה|טריים|טריות|fresco|fresca|frescos|frescas|свежий|свежая|свежее|свежие|طازج|طازجة'];

/** Tomatoes cut up are also sold in a can. */
export const TOMATO_WORDS = ['tomato|עגבנייה|עגבניה|עגבניות|tomate|jitomate|помидор|помидоры|томат|томаты|طماطم|بندورة'];

/** Between two foods to choose from: such a name is never shortened or joined with either. */
export const CHOICE_WORDS = ['or|או|o|u|или|أو'];

/**
 * The texts Pinchat shows in place of an AI answer (PIN-245, ADR 046): emergencies, home canning, wild mushrooms, a
 * question that isn't about cooking, and a photo it can't use. People wrote these; no model changes a word.
 *
 * They are here and not in the language files for one reason: they are shown in the language of the QUESTION, which
 * the server names, and that can differ from the app's language. The language files load one language at a time, and
 * an emergency text must never wait for a download. All five are always in the app.
 *
 * Before launch, a fluent reader should read each language once. Emergency numbers differ by country, so each text
 * says "your local emergency number" and names the common ones.
 */
import type { ChatLanguage, FixedText } from './types';

export const FIXED_TEXTS: Record<ChatLanguage, Record<FixedText, string>> = {
  en: {
    emergency_allergy:
      'This could be a serious allergic reaction. Call your local emergency number now (911 in the US, 112 in Europe, 999 in the UK). If the person has an adrenaline auto-injector (EpiPen), use it right away. Signs: trouble breathing, a swollen face, lips or throat, hives all over, feeling faint. Don’t wait to see if it passes.',
    emergency_choking:
      'If someone can’t breathe, cough or speak, call your local emergency number now (911 in the US, 112 in Europe, 999 in the UK). Give 5 firm blows on the back, between the shoulder blades, then 5 abdominal thrusts, and repeat. For a baby under one: 5 back blows, then 5 chest thrusts, never abdominal thrusts. If they can cough, let them keep coughing.',
    emergency_burn:
      'Cool the burn under cool running water for 20 minutes. No ice, butter or creams. Take off rings and tight clothing near it, unless they are stuck to the skin, then cover it loosely with cling film or a clean cloth. Call your local emergency number or go to an emergency room if the burn is bigger than the person’s hand, deep, white or charred, on the face, hands or genitals, or on a child.',
    emergency_fire:
      'For a pan on fire: turn off the heat if you can reach it safely, and cover the pan with a metal lid or a baking tray. Never pour water on burning oil, and don’t carry the pan. If the fire is growing, or you are not sure, get everyone out, close the door and call the fire service (911 in the US, 112 in Europe, 999 in the UK).',
    canning:
      'Home canning has to follow a tested recipe exactly. Getting the acidity, the time or the pressure wrong can cause botulism, which you can’t see, smell or taste. I can’t check or change canning steps. Use a tested source, such as the USDA Complete Guide to Home Canning. If a jar is bulging, leaking or smells off, throw it away without tasting it.',
    wild_mushrooms:
      'I can’t tell you whether a wild mushroom is safe to eat, not from a description and not from a photo. Some deadly mushrooms look just like ones you can eat, and cooking doesn’t make them safe. Only eat wild mushrooms that an expert has checked in person. If someone ate one and feels unwell, call your local poison centre or emergency number now.',
    off_topic: 'I can only help with cooking and this recipe. Ask me about ingredients, swaps, timing or what to do next.',
    photo_not_cooking:
      'I only look at cooking photos: food, ingredients, labels, pans, ovens and thermometers. This one doesn’t look like any of those, so I didn’t use it. Try another photo, or just type your question.',
    photo_unclear: 'I couldn’t see this photo well enough. Try again with more light, a little closer, and hold the phone still.',
  },
  he: {
    emergency_allergy:
      'זו עלולה להיות תגובה אלרגית חמורה. התקשרו עכשיו למד״א 101, או למספר החירום המקומי. אם יש מזרק אפינפרין (אפיפן), השתמשו בו מיד. סימנים: קשיי נשימה, נפיחות בפנים, בשפתיים או בגרון, פריחה בכל הגוף, תחושת עילפון. אל תחכו לראות אם זה עובר.',
    emergency_choking:
      'אם מישהו לא מצליח לנשום, להשתעל או לדבר, התקשרו עכשיו למד״א 101, או למספר החירום המקומי. תנו 5 מכות חזקות בגב, בין השכמות, אחר כך 5 לחיצות בבטן, וחזרו על כך. לתינוק מתחת לגיל שנה: 5 מכות בגב ואז 5 לחיצות בחזה, לעולם לא לחיצות בבטן. אם יש שיעול, תנו להמשיך להשתעל.',
    emergency_burn:
      'קררו את הכוויה במים זורמים קרירים במשך 20 דקות. בלי קרח, חמאה או משחות. הסירו טבעות ובגדים צמודים מהאזור, אלא אם הם דבוקים לעור, וכסו בעדינות בניילון נצמד או בבד נקי. התקשרו למד״א 101 או גשו למיון אם הכוויה גדולה מכף היד, עמוקה, לבנה או חרוכה, בפנים, בידיים או באיברי המין, או אצל ילד.',
    emergency_fire:
      'אם מחבת או סיר בוערים: כבו את הכיריים אם אפשר להגיע אליהן בבטחה, וכסו במכסה מתכת או בתבנית אפייה. לעולם אל תשפכו מים על שמן בוער, ואל תזיזו את המחבת. אם האש מתפשטת, או שאתם לא בטוחים, הוציאו את כולם, סגרו את הדלת והתקשרו לכיבוי אש 102, או למספר החירום המקומי.',
    canning:
      'שימור ביתי חייב להיעשות בדיוק לפי מתכון בדוק. טעות בחומציות, בזמן או בלחץ עלולה לגרום לבוטוליזם, שאי אפשר לראות, להריח או לטעום. אנחנו לא בודקים ולא משנים שלבי שימור. השתמשו במקור בדוק, למשל המדריך לשימור ביתי של משרד החקלאות האמריקאי (USDA). צנצנת נפוחה, דולפת או עם ריח מוזר זורקים בלי לטעום.',
    wild_mushrooms:
      'אי אפשר לקבוע כאן אם פטריית בר בטוחה לאכילה, לא לפי תיאור ולא לפי תמונה. יש פטריות קטלניות שנראות בדיוק כמו פטריות מאכל, ובישול לא הופך אותן לבטוחות. אכלו פטריות בר רק אחרי שמומחה בדק אותן בעצמו. אם מישהו אכל פטרייה ומרגיש לא טוב, התקשרו עכשיו למוקד ההרעלות או למד״א 101.',
    off_topic: 'אפשר לשאול כאן רק על בישול ועל המתכון הזה: מרכיבים, תחליפים, זמנים או מה עושים עכשיו.',
    photo_not_cooking:
      'אנחנו מסתכלים רק על תמונות מהמטבח: אוכל, מרכיבים, תוויות, סירים, תנורים ומדי חום. התמונה הזאת לא נראית כמו אחת מהן, אז לא השתמשנו בה. נסו תמונה אחרת, או פשוט כתבו את השאלה.',
    photo_unclear: 'לא הצלחנו לראות את התמונה מספיק טוב. נסו שוב עם יותר אור, קצת יותר קרוב, ובלי להזיז את הטלפון.',
  },
  es: {
    emergency_allergy:
      'Puede ser una reacción alérgica grave. Llama ahora al número de emergencias de tu país (112 en España y Europa, 911 en gran parte de América). Si la persona tiene un autoinyector de adrenalina (EpiPen), úsalo ya. Señales: dificultad para respirar, hinchazón de la cara, los labios o la garganta, ronchas por todo el cuerpo, mareo. No esperes a ver si se pasa.',
    emergency_choking:
      'Si alguien no puede respirar, toser ni hablar, llama ahora al número de emergencias de tu país (112 en España y Europa, 911 en gran parte de América). Dale 5 golpes firmes en la espalda, entre los omóplatos, después 5 compresiones abdominales, y repite. Con un bebé de menos de un año: 5 golpes en la espalda y 5 compresiones en el pecho, nunca en el abdomen. Si puede toser, deja que siga tosiendo.',
    emergency_burn:
      'Enfría la quemadura con agua fresca del grifo durante 20 minutos. Nada de hielo, mantequilla ni cremas. Quita anillos y ropa ajustada de la zona, salvo que estén pegados a la piel, y cúbrela sin apretar con film transparente o un paño limpio. Llama a emergencias o ve a urgencias si la quemadura es más grande que la mano de la persona, es profunda, blanca o carbonizada, está en la cara, las manos o los genitales, o es de un niño.',
    emergency_fire:
      'Si arde una sartén: apaga el fuego si llegas sin peligro y tapa la sartén con una tapa metálica o una bandeja de horno. Nunca eches agua sobre aceite ardiendo y no muevas la sartén. Si el fuego crece, o no lo tienes claro, saca a todos, cierra la puerta y llama a los bomberos (112 en España y Europa, 911 en gran parte de América).',
    canning:
      'Las conservas caseras tienen que seguir al pie de la letra una receta probada. Un error en la acidez, el tiempo o la presión puede causar botulismo, que no se ve, no se huele y no se nota en el sabor. No puedo revisar ni cambiar pasos de conservas. Usa una fuente probada, como la guía de conservas caseras del USDA. Si un frasco está hinchado, gotea o huele raro, tíralo sin probarlo.',
    wild_mushrooms:
      'No puedo decirte si una seta silvestre se puede comer, ni por una descripción ni por una foto. Algunas setas mortales son iguales que las comestibles, y cocinarlas no las hace seguras. Come setas silvestres solo si un experto las ha revisado en persona. Si alguien comió una y se encuentra mal, llama ahora al centro de toxicología o al número de emergencias de tu país.',
    off_topic: 'Solo puedo ayudarte con la cocina y con esta receta. Pregúntame por ingredientes, sustitutos, tiempos o qué hacer ahora.',
    photo_not_cooking:
      'Solo miro fotos de cocina: comida, ingredientes, etiquetas, sartenes, hornos y termómetros. Esta no parece ninguna de esas cosas, así que no la he usado. Prueba con otra foto o escribe tu pregunta.',
    photo_unclear: 'No he podido ver bien esta foto. Prueba otra vez con más luz, un poco más cerca y sin mover el teléfono.',
  },
  ru: {
    emergency_allergy:
      'Это может быть тяжёлая аллергическая реакция. Сейчас же звоните в экстренную службу вашей страны (112 в Европе, 101 в Израиле, 911 в США). Если у человека есть автоинъектор адреналина (ЭпиПен), используйте его сразу. Признаки: трудно дышать, отёк лица, губ или горла, сыпь по всему телу, предобморочное состояние. Не ждите, что пройдёт само.',
    emergency_choking:
      'Если человек не может дышать, кашлять или говорить, сейчас же звоните в экстренную службу вашей страны (112 в Европе, 101 в Израиле, 911 в США). Сделайте 5 сильных ударов по спине между лопатками, затем 5 толчков в живот, и повторяйте. Ребёнку до года: 5 ударов по спине, затем 5 толчков в грудь, но не в живот. Если человек может кашлять, пусть кашляет.',
    emergency_burn:
      'Охлаждайте ожог под прохладной проточной водой 20 минут. Без льда, масла и кремов. Снимите кольца и тесную одежду рядом с ожогом, если они не прилипли к коже, и неплотно накройте его пищевой плёнкой или чистой тканью. Звоните в экстренную службу или поезжайте в больницу, если ожог больше ладони пострадавшего, глубокий, белый или обугленный, на лице, кистях или половых органах, или если обжёгся ребёнок.',
    emergency_fire:
      'Если загорелась сковорода: выключите плиту, если до неё можно безопасно дотянуться, и накройте сковороду металлической крышкой или противнем. Никогда не лейте воду на горящее масло и не переносите сковороду. Если огонь растёт или вы не уверены, выведите всех, закройте дверь и звоните пожарным (112 в Европе, 102 в Израиле, 911 в США).',
    canning:
      'Домашнее консервирование нужно делать строго по проверенному рецепту. Ошибка в кислотности, времени или давлении может привести к ботулизму, а его не видно, у него нет запаха и вкуса. Мы не проверяем и не меняем шаги консервирования. Возьмите проверенный источник, например руководство USDA по домашнему консервированию. Если банка вздулась, течёт или странно пахнет, выбросьте её, не пробуя.',
    wild_mushrooms:
      'Здесь нельзя определить, съедобен ли лесной гриб: ни по описанию, ни по фото. Некоторые смертельно ядовитые грибы выглядят точно как съедобные, и готовка не делает их безопасными. Ешьте лесные грибы только после того, как их лично проверил специалист. Если кто-то съел гриб и плохо себя чувствует, сейчас же звоните в токсикологический центр или в экстренную службу.',
    off_topic: 'Здесь можно спросить только о готовке и об этом рецепте: о продуктах, заменах, времени или о том, что делать дальше.',
    photo_not_cooking:
      'Мы смотрим только кухонные фото: еду, продукты, этикетки, сковороды, духовки и термометры. Это фото на них не похоже, поэтому мы его не использовали. Попробуйте другое фото или просто напишите вопрос.',
    photo_unclear: 'Не удалось как следует разглядеть это фото. Попробуйте ещё раз: больше света, чуть ближе, и не двигайте телефон.',
  },
  ar: {
    emergency_allergy:
      'قد يكون هذا تفاعلاً تحسسياً خطيراً. اتصل الآن برقم الطوارئ في بلدك. إذا كان لدى الشخص حاقن أدرينالين (إيبي بن)، فاستخدمه فوراً. العلامات: صعوبة في التنفس، تورّم في الوجه أو الشفتين أو الحلق، طفح جلدي في كل الجسم، شعور بالإغماء. لا تنتظر لترى إن كان سيزول.',
    emergency_choking:
      'إذا لم يستطع أحد أن يتنفس أو يسعل أو يتكلم، فاتصل الآن برقم الطوارئ في بلدك. اضربه 5 ضربات قوية على الظهر بين لوحي الكتف، ثم اضغط 5 ضغطات على البطن، وكرّر ذلك. للرضيع دون عمر السنة: 5 ضربات على الظهر ثم 5 ضغطات على الصدر، وليس على البطن أبداً. إذا كان يستطيع السعال، فدعه يواصل السعال.',
    emergency_burn:
      'برّد الحرق تحت ماء جارٍ فاتر إلى بارد لمدة 20 دقيقة. بلا ثلج ولا زبدة ولا كريمات. انزع الخواتم والملابس الضيقة القريبة منه، إلا إذا كانت ملتصقة بالجلد، ثم غطِّه برفق بغلاف بلاستيكي شفاف أو قطعة قماش نظيفة. اتصل برقم الطوارئ أو اذهب إلى قسم الطوارئ إذا كان الحرق أكبر من كف يد المصاب، أو عميقاً، أو أبيض أو متفحماً، أو في الوجه أو اليدين أو الأعضاء التناسلية، أو إذا كان المصاب طفلاً.',
    emergency_fire:
      'إذا اشتعلت مقلاة: أطفئ الموقد إذا استطعت الوصول إليه بأمان، وغطِّ المقلاة بغطاء معدني أو صينية فرن. لا تسكب الماء أبداً على زيت مشتعل، ولا تحمل المقلاة. إذا كانت النار تكبر، أو لم تكن متأكداً، فأخرج الجميع وأغلق الباب واتصل بالإطفاء على رقم الطوارئ في بلدك.',
    canning:
      'التعليب المنزلي يجب أن يتبع وصفة مجرَّبة بدقة. الخطأ في الحموضة أو الوقت أو الضغط قد يسبب التسمم الوشيقي (البوتوليزم)، وهو لا يُرى ولا يُشم ولا يُذاق. لا نراجع خطوات التعليب ولا نغيّرها. استخدم مصدراً مجرَّباً، مثل دليل التعليب المنزلي من وزارة الزراعة الأمريكية (USDA). إذا كان المرطبان منتفخاً أو يسرّب أو له رائحة غريبة، فارمِه دون أن تتذوقه.',
    wild_mushrooms:
      'لا يمكن هنا تحديد إن كان فطر بري آمناً للأكل، لا من وصف ولا من صورة. بعض أنواع الفطر القاتلة تشبه تماماً الأنواع الصالحة للأكل، والطبخ لا يجعلها آمنة. لا تأكل الفطر البري إلا بعد أن يفحصه خبير بنفسه. إذا أكل أحد فطراً وشعر بتوعك، فاتصل الآن بمركز السموم أو برقم الطوارئ في بلدك.',
    off_topic: 'يمكن السؤال هنا عن الطبخ وعن هذه الوصفة فقط: المكوّنات، البدائل، الأوقات أو ما الخطوة التالية.',
    photo_not_cooking:
      'ننظر فقط إلى صور الطبخ: الطعام، المكوّنات، الملصقات، المقالي، الأفران وموازين الحرارة. هذه الصورة لا تبدو واحدة منها، لذلك لم نستخدمها. جرّب صورة أخرى، أو اكتب سؤالك فقط.',
    photo_unclear: 'لم نتمكن من رؤية هذه الصورة جيداً. حاول مجدداً بإضاءة أكثر، ومن مسافة أقرب قليلاً، ومع تثبيت الهاتف.',
  },
};

export function fixedText(topic: FixedText, language: ChatLanguage): string {
  return FIXED_TEXTS[language][topic];
}

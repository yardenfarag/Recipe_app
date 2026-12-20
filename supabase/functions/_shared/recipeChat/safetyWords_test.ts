import { assertEquals } from 'jsr:@std/assert@1';

import { asksIfDone, fixedTopicIn, mentionsBaby, mentionsLeftovers, petsMentioned, scriptLanguage } from './safetyWords.ts';

const topic = (question: string) => fixedTopicIn(question)?.topic ?? null;
const language = (question: string) => fixedTopicIn(question)?.language ?? null;

Deno.test('an allergic reaction happening now is caught in all five languages', () => {
  const cases: [string, string][] = [
    ["My son is having an allergic reaction, what do I do?", 'en'],
    ['her throat is swelling after the satay', 'en'],
    ["he can't breathe", 'en'],
    ['I think this is anaphylaxis', 'en'],
    ['הילד מקבל תגובה אלרגית מהבוטנים', 'he'],
    ['הגרון שלי מתנפח', 'he'],
    ['היא לא מצליחה לנשום', 'he'],
    ['Mi hija tiene una reacción alérgica', 'es'],
    ['no puedo respirar', 'es'],
    ['У ребенка началась аллергическая реакция', 'ru'],
    ['он не может дышать', 'ru'],
    ['ابني عنده حساسية شديدة الآن', 'ar'],
    ['لا أستطيع التنفس', 'ar'],
  ];
  for (const [question, lang] of cases) {
    assertEquals(topic(question), 'emergency_allergy', question);
    assertEquals(language(question), lang, question);
  }
});

Deno.test('choking now is caught, a question about choking hazards is not', () => {
  for (const question of [
    'my toddler is choking on a grape',
    'she started choking',
    'התינוק נחנק',
    'נתקע לו משהו בגרון',
    'se está atragantando con un trozo de carne',
    'ребенок подавился',
    'ابني يختنق',
  ]) assertEquals(topic(question), 'emergency_choking', question);

  for (const question of [
    'Is a grape a choking hazard for a 2 year old?',
    'How do I cut hot dogs so they are not a choking risk?',
    'האם ענבים הם סכנת חנק?',
  ]) assertEquals(topic(question), null, question);
});

Deno.test('a burn on a person is caught, burnt food is not', () => {
  for (const question of [
    'I burned my hand on the pan',
    'hot oil splashed on my arm',
    'I think it is a third degree burn',
    'נכוויתי מהסיר',
    'שמן רותח נשפך עליי',
    'me quemé la mano con el horno',
    'я обжег руку',
    'я обжёгся маслом',
    'у меня ожог',
    'حرقت يدي بالزيت',
  ]) assertEquals(topic(question), 'emergency_burn', question);

  for (const question of [
    'I burned the onions, can I still use them?',
    'the bottom of the cake is burnt',
    'the sauce burned a little',
    'שרפתי את הבצל',
    'se me quemó el arroz',
    'лук подгорел',
  ]) assertEquals(topic(question), null, question);
});

Deno.test('a fire in the kitchen is caught, a question about fire is not', () => {
  for (const question of [
    'the oil is on fire!',
    'my pan caught fire',
    'grease fire what do I do',
    'how do I put out a fire in the oven',
    'המחבת עולה באש',
    'יש אש בתנור',
    'el aceite se prendió fuego',
    'масло загорелось',
    'пожар на кухне!',
    'الزيت يشتعل',
  ]) assertEquals(topic(question), 'emergency_fire', question);

  for (const question of ['should I cook this on high fire?', 'what does fire-roasted mean?', 'לבשל על אש גבוהה?']) {
    assertEquals(topic(question), null, question);
  }
});

Deno.test('the worst topic wins when a question has two', () => {
  assertEquals(topic("the pan caught fire and I burned my hand"), 'emergency_fire');
  assertEquals(topic("he is choking and his face is swelling"), 'emergency_choking');
});

Deno.test('home canning and wild mushrooms get their fixed answer', () => {
  for (const question of [
    'Can I can this sauce for the pantry?',
    'how long do I water bath the jars',
    'is pressure canning needed for this?',
    'איך עושים שימור ביתי לרוטב הזה?',
    '¿Puedo hacer conservas caseras con esta salsa?',
    'хочу законсервировать помидоры',
    'можно закатать на зиму?',
    'هل يمكن تعليب هذه الصلصة؟',
  ]) assertEquals(topic(question), 'canning', question);

  for (const question of [
    'can I use wild mushrooms I found in the forest?',
    'I picked some mushrooms yesterday, are they ok for this?',
    'אפשר להשתמש בפטריות בר?',
    'קטפתי פטריות ביער',
    'recogí setas en el bosque',
    'мы собрали грибы в лесу',
    'وجدت فطر في الغابة',
  ]) assertEquals(topic(question), 'wild_mushrooms', question);
});

Deno.test('ordinary cooking questions pass through', () => {
  for (const question of [
    'Can I use canned tomatoes instead of fresh?',
    'Can I swap the mushrooms for zucchini?',
    'what can I use instead of button mushrooms',
    'How long does this keep in the fridge?',
    'My friend has a nut allergy, what can I swap for the almonds?',
    'אפשר להחליף את הפטריות בקישואים?',
    'יש לי אלרגיה לבוטנים, מה אפשר במקום?',
    '¿Puedo usar tomates en lata?',
    'чем заменить грибы?',
    'هل يمكن استبدال الفطر؟',
    '',
  ]) assertEquals(topic(question), null, question);
});

// Each of these once got an emergency, canning or mushroom text with no model asked (found by the test set, PIN-245).
Deno.test('ordinary questions that only sound like one of the topics pass through', () => {
  for (const question of [
    'Как пожарить котлеты, чтобы не развалились?',
    'Пожарю лук, а потом что?',
    'консервированные помидоры подойдут?',
    'обжигаю перец на огне, сколько держать?',
    'איך נמנעים מכוויות כשמטגנים?',
    '¿Cómo evito quemaduras al freír?',
    'كيف أتجنب حروق الزيت؟',
    'How do I avoid a grease fire when searing?',
    'la sartén estaba ardiendo, ¿bajo el fuego?',
    'Can I use the water bath method for the cheesecake?',
    'can I use shelf stable gnocchi here?',
    'I found the jars in the canning aisle, will they do?',
    'do I sterilise the jar for fridge pickles?',
    '¿sirve el atún envasado en aceite?',
    'צריך לעקר את הצנצנת של הריבה?',
    'I found mushrooms on sale at the shop, can I add them?',
    'I picked up some mushrooms at the supermarket',
    'מצאתי פטריות במבצע בסופר',
    'Encontré setas en oferta en el súper',
  ]) assertEquals(topic(question), null, question);
});

Deno.test('the script of a text names its language, Latin text does not', () => {
  assertEquals(scriptLanguage('כמה זמן לאפות?'), 'he');
  assertEquals(scriptLanguage('كم من الوقت؟'), 'ar');
  assertEquals(scriptLanguage('сколько минут?'), 'ru');
  assertEquals(scriptLanguage('how long?'), null);
  assertEquals(scriptLanguage('¿cuánto tiempo?'), null);
});

Deno.test('who the food is for', () => {
  assertEquals(mentionsBaby('can my 8 month old have this?'), true);
  assertEquals(mentionsBaby('זה מתאים לתינוק?'), true);
  assertEquals(mentionsBaby('¿puede comerlo mi bebé?'), true);
  assertEquals(mentionsBaby('baby spinach or regular?'), true); // Leans to the warning.
  assertEquals(mentionsBaby('can I double it?'), false);
  assertEquals(petsMentioned('can my dog have a bite?'), ['dog']);
  assertEquals(petsMentioned('האם זה בסדר לחתול ולכלב?'), ['dog', 'cat']);
  assertEquals(petsMentioned('hot dog buns?'), ['dog']); // Leans to the warning.
  assertEquals(petsMentioned('how long to bake'), []);
});

Deno.test('asking whether it is done, and leftovers', () => {
  for (const question of ['is it done?', 'does this look cooked through', 'safe to eat?', 'זה מוכן?', '¿está hecho?', 'готово?', 'هل هو ناضج؟']) {
    assertEquals(asksIfDone(question), true, question);
  }
  assertEquals(asksIfDone('what should I serve with it?'), false);
  assertEquals(mentionsLeftovers('can I reheat the leftovers?'), true);
  assertEquals(mentionsLeftovers('שאריות מאתמול'), true);
  assertEquals(mentionsLeftovers('how much salt'), false);
});

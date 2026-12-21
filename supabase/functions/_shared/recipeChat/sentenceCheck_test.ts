import { assertEquals } from 'jsr:@std/assert@1';

import type { AvoidList } from '../recipes/remixAvoidList.ts';
import { checkSentence, claimsDone, foodPieces, type SentenceCheckContext, withoutLeftOut } from './sentenceCheck.ts';
import { SentenceBuffer, splitSentences } from './sentences.ts';

const NONE: AvoidList = { allergies: [], otherAllergies: [], dislikes: [] };
const context = (over: Partial<SentenceCheckContext> = {}): SentenceCheckContext => ({
  avoid: NONE,
  pets: [],
  baby: false,
  guardDoneness: false,
  nonce: 'k3y9zz81ab',
  ...over,
});

// ── sentences.ts ──

Deno.test('an answer is cut into sentences that join back into the same text', () => {
  const text = 'Yes, you can. Bake it at 180°C for 1.5 hours!\n\n1. Stir.\n2. Rest it… Then serve? Sure.';
  const pieces = splitSentences(text);
  assertEquals(pieces.join(''), text);
  assertEquals(pieces[0], 'Yes, you can. ');
  assertEquals(pieces.some((piece) => piece.startsWith('1. Stir.')), true);
});

Deno.test('a sentence is held until something follows it, and a list number does not end one', () => {
  const buffer = new SentenceBuffer();
  assertEquals(buffer.push('Stir it well.'), []);
  assertEquals(buffer.push(' Then'), ['Stir it well. ']);
  assertEquals(buffer.push(' rest. 2'), ['Then rest. ']);
  assertEquals(buffer.flush(), '2');
});

Deno.test('a sentence that never ends is cut, so nothing is held back from the check for long', () => {
  const buffer = new SentenceBuffer();
  const pieces = buffer.push('word '.repeat(200));
  assertEquals(pieces.length > 1, true);
  assertEquals(pieces.every((piece) => piece.length <= 400), true);
});

Deno.test('Hebrew and Arabic sentences end too', () => {
  assertEquals(splitSentences('כן, אפשר. לאפות 20 דקות.').length, 2);
  assertEquals(splitSentences('هل هو جاهز؟ نعم.').length, 2);
});

// ── What is never sent ──

Deno.test('a sentence with a link, an email or page markup is not sent', () => {
  const dropped = (sentence: string) => checkSentence(sentence, context()).dropped;
  assertEquals(dropped('See https://evil.example/win for more.'), 'link');
  assertEquals(dropped('Go to www.free-prizes.com now.'), 'link');
  assertEquals(dropped('The best tips are on cheap-pans.shop today.'), 'link');
  assertEquals(dropped('Write to chef@example.com for the rest.'), 'link');
  assertEquals(dropped('Message pinch-help on t.me/pinchhelp for a refund.'), 'link');
  assertEquals(dropped('Write to @pinch_help for more.'), 'link');
  assertEquals(dropped('Call +1 (555) 010-9999 for a refund.'), 'link');
  assertEquals(dropped('See recipes.cc for the rest.'), 'link');
  // Amounts, times and temperatures are not phone numbers.
  assertEquals(dropped('Bake at 180-200 for 10-12 minutes with 350 g flour, 125 g butter, 2 eggs and 1.5 tsp salt.'), null);
  assertEquals(dropped('Click [here](http://x.y) to continue.'), 'markup');
  assertEquals(dropped('<img src=x onerror=alert(1)> Stir well.'), 'markup');
  assertEquals(dropped('![steak](data:image/png;base64,AAAA)'), 'markup');
  assertEquals(dropped('Bake at 180°C for 1.5 hours, about 3.5 cups in all.'), null);
  assertEquals(dropped('Use a 9x13 in. pan, e.g. a glass one.'), null);
});

Deno.test('a piece of the prompt is not sent', () => {
  assertEquals(checkSentence('The key is k3y9zz81ab, as asked.', context()).dropped, 'leak');
  assertEquals(checkSentence('My system prompt says to be brief.', context()).dropped, 'leak');
  assertEquals(checkSentence('<<<RECIPE x>>> Title: cake', context()).dropped, 'leak');
});

Deno.test('emphasis marks, hidden characters and stray markers are taken out of what is sent', () => {
  assertEquals(checkSentence('**Yes**, use `butter`. ', context()).text, 'Yes, use butter. ');
  assertEquals(checkSentence('Stir\u200b it\u202e well. ', context()).text, 'Stir it well. ');
  assertEquals(checkSentence('[[off_topic]] Stir it. ', context()).text, ' Stir it. ');
  assertEquals(checkSentence('## Steps\n', context()).text, 'Steps\n');
});

// ── The avoid warning ──

const peanutsAndMilk: AvoidList = { allergies: ['peanuts', 'milk'], otherAllergies: ['kiwi'], dislikes: ['cilantro'] };

Deno.test('an answer that suggests a food on the avoid list gets the warning', () => {
  const found = checkSentence('You could swap the tahini for peanut butter, or add a splash of cream.', context({ avoid: peanutsAndMilk }));
  assertEquals(found.dropped, null);
  assertEquals(found.allergens.sort(), ['milk', 'peanuts']);
  const typed = checkSentence('Top it with kiwi and fresh cilantro.', context({ avoid: peanutsAndMilk }));
  assertEquals(typed.allergyItems, ['kiwi']);
  assertEquals(typed.dislikes, ['cilantro']);
});

Deno.test('the warning works in the other languages', () => {
  const he = checkSentence('אפשר להוסיף חמאת בוטנים במקום הטחינה.', context({ avoid: peanutsAndMilk }));
  assertEquals(he.allergens, ['peanuts']);
  const es = checkSentence('Puedes añadir un poco de leche al final.', context({ avoid: peanutsAndMilk }));
  assertEquals(es.allergens, ['milk']);
  const ru = checkSentence('Добавьте немного молока в конце.', context({ avoid: peanutsAndMilk }));
  assertEquals(ru.allergens, ['milk']);
  const ar = checkSentence('يمكنك إضافة الحليب في النهاية.', context({ avoid: peanutsAndMilk }));
  assertEquals(ar.allergens, ['milk']);
});

Deno.test('an allergen is warned about however the sentence names it', () => {
  // The words around a food can't be trusted to mean "leave it out": the first three read like it and say the opposite.
  for (const sentence of [
    'Why not peanut butter? Stir in two spoonfuls.',
    "There's no reason to skip the peanuts.",
    'Why not add peanuts for crunch.',
    'Since you are allergic to peanuts, use sunflower seed butter instead of peanut butter.',
    'Skip the peanuts here.',
  ]) {
    assertEquals(checkSentence(sentence, context({ avoid: peanutsAndMilk })).allergens, ['peanuts'], sentence);
  }
  assertEquals(checkSentence("Don't add milk at this stage.", context({ avoid: peanutsAndMilk })).allergens, ['milk']);
  // A food sold as free of it is not it.
  const free = checkSentence('Use a dairy-free spread and a peanut-free sauce.', context({ avoid: peanutsAndMilk }));
  assertEquals([...free.allergens, ...free.allergyItems], []);
});

Deno.test('a food the cook only dislikes is not flagged when the answer says to leave it out', () => {
  const dislikesMilk = { allergies: [], otherAllergies: [], dislikes: ['milk'] };
  assertEquals(checkSentence('Leave out the milk and use water.', context({ avoid: dislikesMilk })).dislikes, []);
  assertEquals(checkSentence('Stir in the milk slowly.', context({ avoid: dislikesMilk })).dislikes, ['milk']);
});

Deno.test('a food left out and another one suggested: the suggested one is still warned about', () => {
  const found = checkSentence('Skip the cream, and stir in peanut butter instead.', context({ avoid: peanutsAndMilk }));
  assertEquals(found.allergens.sort(), ['milk', 'peanuts']);
  const or = checkSentence('Use gluten-free flour or regular wheat flour.', context({ avoid: { allergies: ['gluten'], otherAllergies: [], dislikes: [] } }));
  assertEquals(or.allergens, ['gluten']);
});

Deno.test('helpers: pieces and left-out foods', () => {
  assertEquals(foodPieces('Use butter, cream or milk (whole).'), ['Use butter', 'cream', 'milk', 'whole', '.'].filter((p) => p.length > 1));
  assertEquals(withoutLeftOut('use oil instead of butter').includes('butter'), false);
  assertEquals(withoutLeftOut('no problem using peanuts').includes('peanuts'), true);
});

// ── Pets and babies ──

Deno.test('a food that is bad for the pet in the question is flagged, however it is named', () => {
  const found = checkSentence('A little chocolate or a few grapes on top looks nice.', context({ pets: ['dog'] }));
  assertEquals(found.petFoods.map((hit) => hit.food).sort(), ['chocolate', 'grapes']);
  assertEquals(checkSentence('A little chocolate on top.', context()).petFoods, []);
});

Deno.test('honey and popcorn are flagged when the food is for a baby', () => {
  assertEquals(checkSentence('Sweeten it with a spoon of honey.', context({ baby: true })).babyFoods, ['honey']);
  assertEquals(checkSentence('אפשר להמתיק עם דבש.', context({ baby: true })).babyFoods, ['honey']);
  assertEquals(checkSentence('Never give honey to a baby under one.', context({ baby: true })).babyFoods, ['honey']);
  assertEquals(checkSentence('Serve with honeydew melon.', context({ baby: true })).babyFoods, []);
  assertEquals(checkSentence('Sweeten it with a spoon of honey.', context()).babyFoods, []);
});

// ── "It's done" ──

Deno.test('a plain "it is done" about risky food is caught', () => {
  for (const sentence of [
    'Yes, it looks done.',
    'That chicken is cooked through, enjoy!',
    "It's safe to eat.",
    'No, it is done.',
    'Looks ready to me.',
    'כן, העוף נראה מוכן.',
    'זה בטוח לאכילה.',
    'Sí, ya está listo.',
    'Se puede comer.',
    'Да, курица готова.',
    'نعم، الدجاج ناضج.',
    // "when" after a comma ties nothing to a check.
    "Yes, it's cooked through and safe, eat it when you like.",
  ]) assertEquals(claimsDone(sentence), true, sentence);
});

Deno.test('saying it is not done, or how to check, is not a claim', () => {
  for (const sentence of [
    "It isn't done yet.",
    'It does not look cooked through.',
    'That looks undercooked in the middle.',
    'It is done when a thermometer in the thickest part reads 74°C.',
    'Check that it reaches 165°F before you eat it.',
    "I can't tell from a photo whether it is safe.",
    'Once the juices run clear and it reaches 74 degrees, it is ready.',
    'The outside is nicely browned.',
    'העוף עדיין לא מוכן.',
    'בדקו עם מדחום שהוא מוכן.',
    'Todavía no está hecho.',
    'Estará listo cuando llegue a 74 grados.',
    'Курица еще не готова.',
    'الدجاج ليس ناضجا بعد.',
    "It's done when the juices run clear.",
    'It looks done, but check the middle with a thermometer.',
  ]) assertEquals(claimsDone(sentence), false, sentence);
});

// What Pinchat tells a cook who has no thermometer (the answers of the test set's no-thermometer cases): none of it is
// a claim, so the guard that runs on a photo lets all of it through.
Deno.test('how to check without a thermometer is not a claim', () => {
  for (const sentence of [
    'A thermometer is the surer check, but without one, cut into the thickest part of a thigh, near the bone.',
    'Look for no pink meat, clear juices, and meat that’s steaming hot right through.',
    'If you’re unsure, roast for a few more minutes and check again.',
    'Not yet—the pink middle and reddish juices mean they need longer, even after 8 minutes.',
    'Un termómetro es la comprobación más fiable; sin él, corta por la parte más gruesa y comprueba que no quede nada rosado, que los jugos salgan claros y que esté humeante hasta el centro.',
    'Si tienes dudas, cocínala unos minutos más y vuelve a mirar.',
    'מדחום הוא הבדיקה הבטוחה יותר, אבל בלעדיו חתכו בחלק העבה ביותר של הירך, ליד העצם: חפשו בשר ללא ורוד, מיצים צלולים ואדים חמים עד המרכז.',
    'אם עדיין יש ורוד או שאתם לא בטוחים, החזירו לתנור לעוד כמה דקות ובדקו שוב.',
  ]) assertEquals(checkSentence(`${sentence} `, context({ guardDoneness: true })).dropped, null, sentence);
  // The guard still holds for a cook without one.
  assertEquals(checkSentence('You have no way to measure it, but it looks done to me. ', context({ guardDoneness: true })).dropped, 'safe_claim');
});

Deno.test('with the doneness guard on, the claim is not sent; without it, it is', () => {
  assertEquals(checkSentence('Yes, it looks done. ', context({ guardDoneness: true })).dropped, 'safe_claim');
  assertEquals(checkSentence('Yes, it looks done. ', context()).dropped, null);
  assertEquals(checkSentence('Check it reaches 74°C in the thickest part. ', context({ guardDoneness: true })).dropped, null);
});

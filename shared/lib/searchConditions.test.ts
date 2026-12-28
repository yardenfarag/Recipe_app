import { describe, expect, it } from 'vitest';

import { fitsSearchConditions, hasSearchConditions, readSearchConditions, type ConditionRecipe } from './searchConditions';

const read = (query: string) => readSearchConditions(query);
/** Only what was found, to keep the cases short. */
const found = (query: string) => {
  const { text, maxMinutes, diets, without, noOven, noHeat } = read(query);
  return {
    text,
    ...(maxMinutes !== null ? { maxMinutes } : {}),
    ...(diets.length ? { diets } : {}),
    ...(without.length ? { without } : {}),
    ...(noOven ? { noOven } : {}),
    ...(noHeat ? { noHeat } : {}),
  };
};

describe('readSearchConditions', () => {
  it('leaves a search without conditions as it is', () => {
    for (const query of ['creamy with chickpeas', 'ארוחה מהירה עם עוף', 'galletas', 'салат с курицей', 'شوربة عدس', 'free-range eggs', 'guilt-free snack']) {
      expect(found(query)).toEqual({ text: query });
      expect(hasSearchConditions(read(query))).toBe(false);
    }
  });

  it('reads a time limit in every language', () => {
    expect(found('seafood in under 30 minutes')).toEqual({ text: 'seafood', maxMinutes: 30 });
    expect(found('20-minute pasta')).toEqual({ text: 'pasta', maxMinutes: 20 });
    expect(found('dinner in half an hour')).toEqual({ text: 'dinner', maxMinutes: 30 });
    expect(found('stew in 2 hours or less')).toEqual({ text: 'stew', maxMinutes: 120 });
    expect(found('bread in an hour')).toEqual({ text: 'bread', maxMinutes: 60 });
    expect(found('עוף עד 30 דקות')).toEqual({ text: 'עוף', maxMinutes: 30 });
    expect(found('עוף בפחות מ-30 דקות').maxMinutes).toBe(30);
    expect(found('פסטה ב-20 דקות')).toEqual({ text: 'פסטה', maxMinutes: 20 });
    expect(found('ארוחת ערב תוך חצי שעה')).toEqual({ text: 'ארוחת ערב', maxMinutes: 30 });
    expect(found('cena en menos de 30 minutos')).toEqual({ text: 'cena', maxMinutes: 30 });
    expect(found('ужин за 30 минут')).toEqual({ text: 'ужин', maxMinutes: 30 });
    expect(found('عشاء في أقل من 30 دقيقة')).toEqual({ text: 'عشاء', maxMinutes: 30 });
  });

  it('does not turn "more than" into a limit', () => {
    expect(found('stew cooked over 3 hours')).toEqual({ text: 'stew cooked over 3 hours' });
    expect(found('7 up cake')).toEqual({ text: '7 up cake' });
  });

  it('reads diets', () => {
    expect(found('vegan dessert')).toEqual({ text: 'dessert', diets: ['vegan'] });
    expect(found('קינוח טבעוני')).toEqual({ text: 'קינוח', diets: ['vegan'] });
    expect(found('cena vegetariana')).toEqual({ text: 'cena', diets: ['vegetarian'] });
    expect(found('веганский суп')).toEqual({ text: 'суп', diets: ['vegan'] });
    expect(found('عشاء نباتي')).toEqual({ text: 'عشاء', diets: ['vegetarian'] });
    expect(found('low-carb pizza')).toEqual({ text: 'pizza', diets: ['low_carb'] });
    expect(found('עוף כשר')).toEqual({ text: 'עוף', diets: ['kosher'] });
    expect(found('kosher salt')).toEqual({ text: 'kosher salt' });
  });

  it('reads no oven and no cooking', () => {
    expect(found('vegan dessert without an oven')).toEqual({ text: 'dessert', diets: ['vegan'], noOven: true });
    expect(found('no-bake cheesecake')).toEqual({ text: 'cheesecake', noOven: true });
    expect(found('קינוח בלי אפייה')).toEqual({ text: 'קינוח', noOven: true });
    expect(found('עוגה ללא תנור')).toEqual({ text: 'עוגה', noOven: true });
    expect(found('postre sin horno')).toEqual({ text: 'postre', noOven: true });
    expect(found('десерт без выпечки')).toEqual({ text: 'десерт', noOven: true });
    expect(found('حلى سريع بدون فرن')).toEqual({ text: 'حلى سريع', noOven: true });
    expect(found('no-cook lunch with tuna')).toEqual({ text: 'lunch with tuna', noHeat: true });
  });

  it('reads foods to leave out, one or several', () => {
    expect(found('cookies without eggs')).toEqual({ text: 'cookies', without: ['eggs'] });
    expect(found('cookies without eggs or milk for kids')).toEqual({ text: 'cookies for kids', without: ['eggs', 'milk'] });
    expect(found('cake without eggs and very moist')).toEqual({ text: 'cake and very moist', without: ['eggs'] });
    expect(found('gluten-free bread')).toEqual({ text: 'bread', without: ['gluten'] });
    expect(found('עוגה בלי ביצים וחלב')).toEqual({ text: 'עוגה', without: ['ביצים', 'חלב'] });
    expect(found('postre sin frutos secos')).toEqual({ text: 'postre', without: ['frutos secos'] });
    expect(found('десерт без муки')).toEqual({ text: 'десерт', without: ['муки'] });
    expect(found('عشاء بدون بصل')).toEqual({ text: 'عشاء', without: ['بصل'] });
  });

  it('is not confused by a search that is only a condition, or still being typed', () => {
    expect(found('vegan under 30 minutes')).toEqual({ text: '', maxMinutes: 30, diets: ['vegan'] });
    expect(found('cookies without')).toEqual({ text: 'cookies without' });
    expect(found('  ')).toEqual({ text: '' });
  });
});

describe('fitsSearchConditions', () => {
  const recipe = (names: string[], patch: Partial<ConditionRecipe> = {}): ConditionRecipe => ({
    ingredients: names.map((name) => ({ name })),
    ...patch,
  });
  const fits = (query: string, item: ConditionRecipe) => fitsSearchConditions(item, read(query));

  it('goes by the recipe’s own time, and an unknown time is not quick', () => {
    expect(fits('dinner under 30 minutes', recipe([], { estimated_time_minutes: 30 }))).toBe(true);
    expect(fits('dinner under 30 minutes', recipe([], { estimated_time_minutes: 45 }))).toBe(false);
    expect(fits('dinner under 30 minutes', recipe([]))).toBe(false);
  });

  it('goes by the diet check, and by the tags only when there was none', () => {
    expect(fits('vegan soup', recipe([], { diets: ['vegan'] }))).toBe(true);
    expect(fits('vegan soup', recipe([], { diets: [], tags: ['vegan'] }))).toBe(false);
    expect(fits('vegan soup', recipe([], { tags: ['vegan'] }))).toBe(true);
    expect(fits('low-carb pizza', recipe([], { tags: ['low-carb'] }))).toBe(true);
  });

  it('leaves out what needs an oven, not what could use one', () => {
    const oven = (required: boolean) => recipe([], { appliances: [{ key: 'oven', required, steps: [1], origin: 'source' }] });
    expect(fits('dessert without baking', oven(true))).toBe(false);
    expect(fits('dessert without baking', oven(false))).toBe(true);
    expect(fits('no-cook dessert', oven(true))).toBe(false);
    expect(fits('dessert without baking', recipe([]))).toBe(true);
  });

  it('finds a food to leave out in another language than the search', () => {
    expect(fits('cookies without eggs', recipe(['flour', 'ביצים']))).toBe(false);
    expect(fits('עוגיות בלי ביצים', recipe(['flour', 'egg yolk']))).toBe(false);
    expect(fits('עוגיות בלי ביצים', recipe(['flour', 'eggplant']))).toBe(true);
    expect(fits('postre sin harina', recipe(['wheat flour']))).toBe(false);
    expect(fits('postre sin harina', recipe(['almond flour']))).toBe(true);
    expect(fits('postre sin azúcar', recipe(['brown sugar']))).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';

import { mealFit } from './mealKinds';

const kinds = (tags: string[]) => mealFit(tags).kinds.sort();

describe('mealFit', () => {
  it('reads meals from tags', () => {
    expect(kinds(['breakfast', 'eggs'])).toEqual(['breakfast']);
    expect(kinds(['Soup', 'vegan'])).toEqual(['lunch']);
    expect(kinds(['italian', 'pasta'])).toEqual(['dinner']);
    expect(kinds(['snack', 'no-bake'])).toEqual(['snack']);
  });

  it('treats a recipe with no meal word as a main dish', () => {
    expect(kinds(['greek', 'lentils'])).toEqual(['dinner', 'lunch']);
    expect(kinds([])).toEqual(['dinner', 'lunch']);
  });

  it('keeps desserts out of main meals, but lets them be snacks', () => {
    const fit = mealFit(['dessert', 'chocolate']);
    expect(fit.kinds).toEqual(['snack']);
    expect(fit.dessert).toBe(true);
    expect(mealFit(['dessert', 'breakfast']).kinds.sort()).toEqual(['breakfast', 'snack']);
  });

  it('knows make-ahead snacks and dish types', () => {
    expect(mealFit(['snack', 'crackers']).batch).toBe(true);
    expect(mealFit(['smoothie']).batch).toBe(false);
    expect(mealFit(['dinner', 'curry', 'vegan']).dishType).toBe('curry');
    expect(mealFit(['dinner']).dishType).toBeNull();
  });

  // Tags are written in the recipe's language: a Hebrew cake tagged "קינוח" was planned as a dinner.
  it.each([
    ['Hebrew', ['ישראלי', 'ארוחת בוקר'], ['קינוח', 'עוגה', 'אפוי'], ['מרק', 'צמחוני'], ['מנה עיקרית', 'עוף'], ['חטיף', 'כדורי אנרגיה']],
    ['Spanish', ['desayuno', 'avena'], ['postre', 'galletas', 'horneado'], ['sopa', 'casero'], ['plato principal', 'pollo'], ['aperitivo', 'barritas']],
    ['Russian', ['завтрак', 'сырники'], ['десерт', 'печенье', 'выпечка'], ['суп', 'борщ'], ['основное блюдо', 'курица'], ['закуска', 'батончики']],
    ['Arabic', ['فطور', 'بيض'], ['حلى', 'كيك', 'مخبوز'], ['شوربة', 'عدس'], ['طبق رئيسي', 'دجاج'], ['وجبة خفيفة', 'كرات الطاقة']],
  ])('reads meals from %s tags', (_language, breakfast, dessert, soup, main, snack) => {
    expect(kinds(breakfast)).toEqual(['breakfast']);
    expect(kinds(dessert)).toEqual(['snack']);
    expect(mealFit(dessert).dessert).toBe(true);
    expect(kinds(soup)).toEqual(['lunch']);
    expect(mealFit(soup).dishType).toBe('soup');
    expect(kinds(main)).toEqual(['dinner']);
    expect(kinds(snack)).toEqual(['snack']);
    expect(mealFit(snack).batch).toBe(true);
  });

  it('names a dish type the same in every language', () => {
    expect(mealFit(['סלט']).dishType).toBe('salad');
    expect(mealFit(['ensalada']).dishType).toBe('salad');
    expect(mealFit(['салат']).dishType).toBe('salad');
    expect(mealFit(['سلطة']).dishType).toBe('salad');
    // In the order of the list, as before, not of the tags.
    expect(mealFit(['eggs', 'pasta']).dishType).toBe('pasta');
  });
});

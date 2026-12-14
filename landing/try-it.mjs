// "Watch one recipe become yours" on the landing page: one pasta, changed by how the visitor cooks.
// Fixed rules, no AI and no requests. They are the ones the app shows in its first questions
// (shared/lib/sampleRecipe.ts; a test keeps the two in step).
//
// The build (scripts/site-pages.mjs) imports this file to write the section's first state into the
// page, so it is readable without JavaScript and nothing jumps when the script starts. In the
// browser it is /try-it.js.

// Amounts for four people: [metric, unit] and [cups and spoons, unit]. No unit: a plain count.
const FOODS = {
  penne: { contains: ['gluten', 'starch'], metric: [400, 'g'], cups: [4, 'cup'] },
  glutenFreePenne: { contains: ['starch'], metric: [400, 'g'], cups: [4, 'cup'] },
  zucchini: { contains: [], metric: [500, 'g'], cups: [4, 'cup'] },
  chicken: { contains: ['meat'], metric: [500, 'g'], cups: [2, ''] },
  tofu: { contains: [], metric: [500, 'g'], cups: [2, 'cup'] },
  cream: { contains: ['milk'], metric: [240, 'ml'], cups: [1, 'cup'] },
  coconutMilk: { contains: [], metric: [240, 'ml'], cups: [1, 'cup'] },
  parmesan: { contains: ['milk'], metric: [50, 'g'], cups: [0.5, 'cup'] },
  nutritionalYeast: { contains: [], metric: [20, 'g'], cups: [0.25, 'cup'] },
  mushrooms: { contains: [], metric: [200, 'g'], cups: [2, 'cup'] },
  garlic: { contains: [], metric: [4, 'clove'], cups: [4, 'clove'] },
  onion: { contains: [], metric: [1, ''], cups: [1, ''] },
};

export const RECIPE = ['penne', 'chicken', 'cream', 'parmesan', 'mushrooms', 'garlic', 'onion'];
export const RECIPE_SERVES = 4;

export const DIETS = ['vegan', 'vegetarian', 'dairy_free', 'gluten_free', 'low_carb', 'kosher'];
export const DISLIKES = ['mushrooms', 'onion', 'garlic'];
export const PEOPLE = [1, 2, 4, 6];
export const UNITS = ['metric', 'cups'];

// What each diet takes out of this recipe.
const DIET_OUT = {
  vegan: ['meat', 'milk'],
  vegetarian: ['meat'],
  dairy_free: ['milk'],
  gluten_free: ['gluten'],
  low_carb: ['starch'],
  // Chicken stays, so the dairy goes.
  kosher: ['milk'],
};

// Best first. The first that fits wins; none fits means it is left out.
const INSTEAD = {
  penne: ['glutenFreePenne', 'zucchini'],
  chicken: ['tofu'],
  cream: ['coconutMilk'],
  parmesan: ['nutritionalYeast'],
};

// Opens on an example, so the idea is clear before anyone taps.
export const FIRST_CHOICES = { diets: ['dairy_free'], dislikes: ['mushrooms'], people: 2, units: 'metric' };
const AS_POSTED = { diets: [], dislikes: [], people: RECIPE_SERVES, units: 'cups' };

/** Every ingredient, what it becomes (`to`; null: left out) and why (null: it stays). */
export function fitRecipe({ diets, dislikes }) {
  const reason = (food) => {
    const diet = diets.find((key) => DIET_OUT[key].some((out) => FOODS[food].contains.includes(out)));
    if (diet) return { diet };
    return dislikes.includes(food) ? { dislike: food } : null;
  };
  return RECIPE.map((food) => {
    const because = reason(food);
    const to = because ? ((INSTEAD[food] ?? []).find((option) => !reason(option)) ?? null) : null;
    return { food, to, because };
  });
}

const PARTS = { 0: '', 0.25: '¼', 0.5: '½', 0.75: '¾' };

// `part` is for less than one ("½ cup"); the rest are the language's plural forms.
function plural(forms, n, lang) {
  return n < 1 ? forms.part : (forms[new Intl.PluralRules(lang).select(n)] ?? forms.other);
}

/** "120 ml", "1½ cups", "2 cloves". */
export function amountText(food, { people, units }, text, lang) {
  let [n, unit] = FOODS[food][units];
  n = (n * people) / RECIPE_SERVES;
  if (unit === 'g' || unit === 'ml') {
    return `${n > 10 ? Math.round(n / 5) * 5 : n} ${text.amounts[unit]}`;
  }
  // Too small for a measuring cup, or between two of its quarters.
  if (unit === 'cup' && n % 0.25 !== 0) {
    n *= 16;
    unit = 'tbsp';
  }
  const whole = Math.floor(n);
  const number = `${whole || ''}${PARTS[n - whole]}`;
  return unit ? `${number} ${plural(text.amounts[unit], n, lang)}` : number;
}

/** Everything the recipe card shows for these choices, as plain text. */
export function describeRecipe(choices, text, lang) {
  const lower = (value) => value.toLocaleLowerCase(lang);
  const fitted = fitRecipe(choices);
  const whyText = (because) => {
    if (!because) return '';
    if (because.diet) return text.becauseDiet.replace('{diet}', lower(text.diets[because.diet]));
    return text.becauseAvoid.replace('{food}', lower(text.foods[because.dislike]));
  };
  const rows = fitted.map(({ food, to, because }) => ({
    food,
    from: text.foods[food],
    changed: because !== null,
    to: because ? (to ? text.foods[to] : text.leftOut) : '',
    why: whyText(because),
    amount: because && !to ? '' : amountText(to ?? food, choices, text, lang),
  }));
  const swaps = fitted.filter((row) => row.to).length;
  const gone = fitted.filter((row) => row.because && !row.to);
  // The dot stays with the words before it, so no line starts with one.
  const line = [
    text.servings.replace('{n}', choices.people),
    choices.units === 'metric' ? text.inGrams : text.inCups,
    ...(swaps ? [plural(text.swaps, swaps, lang).replace('{n} ', `${swaps}\u00A0`)] : []),
    ...gone.map((row) => text.without.replace('{food}', lower(text.foods[row.food]))),
  ].join(' · ');
  return { rows, line: line.charAt(0).toLocaleUpperCase(lang) + line.slice(1) };
}

function start(root) {
  const text = JSON.parse(document.getElementById('try-text').textContent);
  const lang = document.documentElement.lang;
  const form = root.querySelector('form');
  const strip = root.querySelector('.made-yours');
  const toggle = root.querySelector('.try-toggle');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let original = false;

  // New words rise into place. Words that stay the same don't move.
  function say(element, value) {
    if (element.textContent === value) return;
    element.textContent = value;
    if (!value || still.matches || !element.animate) return;
    element.animate(
      [
        { opacity: 0, transform: 'translateY(7px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 380, easing: 'cubic-bezier(0.2, 0.6, 0.2, 1)' },
    );
  }

  function choices() {
    const picked = (name) =>
      [...form.querySelectorAll(`input[name="${name}"]:checked`)].map((input) => input.value);
    return {
      diets: picked('diet'),
      dislikes: picked('dislike'),
      people: Number(picked('people')[0]),
      units: picked('units')[0],
    };
  }

  function show() {
    const { rows, line } = describeRecipe(original ? AS_POSTED : choices(), text, lang);
    for (const row of rows) {
      const item = root.querySelector(`[data-food="${row.food}"]`);
      item.classList.toggle('is-changed', row.changed);
      item.querySelector('.try-more').setAttribute('aria-hidden', String(!row.changed));
      // Going back, the words stay while the line closes over them.
      if (row.changed) {
        say(item.querySelector('.try-to'), row.to);
        say(item.querySelector('.try-why'), row.why);
      }
      say(item.querySelector('.try-amount'), row.amount);
    }
    strip.classList.toggle('is-original', original);
    say(strip.querySelector('b'), original ? text.original : text.mine);
    say(strip.querySelector('.made-yours-line'), line);
    say(toggle.firstElementChild, original ? text.showMine : text.showOriginal);
  }

  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('change', () => {
    original = false;
    show();
  });
  toggle.addEventListener('click', () => {
    original = !original;
    show();
  });
  // A browser that kept the visitor's choices over a reload gets the recipe for those.
  show();
}

if (typeof document !== 'undefined') {
  const root = document.getElementById('try-it');
  if (root) start(root);
}

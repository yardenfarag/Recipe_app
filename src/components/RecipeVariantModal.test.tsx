/**
 * The remix sheet (PIN-204): takes to pick from, a take in full, using one, leaving while it works, and a timeout.
 * The request is replaced by a recorder whose answers the test settles; the wait ring and the reveal are stand-ins.
 * React Native Testing Library v14: render and fireEvent are async, always await them.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { getThemePackColors } from '@shared/constants/themes';
import { getRemixJob, resetRemixJobsForTests } from '@shared/lib/remixJobs';
import type { TransformRecipeResult } from '@shared/lib/supabase/transformRecipe';
import { initI18n } from '@/i18n/config';

import { RecipeVariantModal } from './RecipeVariantModal';

const h = vi.hoisted(() => {
  type Pending = { args: unknown[]; resolve: (result: unknown) => void };
  const pending: Pending[] = [];
  return {
    pending,
    transformRecipe: vi.fn(
      (...args: unknown[]) => new Promise((resolve) => pending.push({ args, resolve })),
    ),
    push: vi.fn(),
    announce: vi.fn(),
    haptics: { remixReady: vi.fn(), remixApplied: vi.fn(), error: vi.fn() },
    /** The sheet's latest onDismiss: the test calls it to say the native sheet has gone away. */
    dismiss: { current: undefined as undefined | (() => void) },
  };
});

vi.mock('@shared/lib/supabase/client', () => ({ supabase: {} }));
vi.mock('@shared/lib/supabase/transformRecipe', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  transformRecipe: h.transformRecipe,
}));
vi.mock('expo-router', () => ({ router: { push: h.push } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist' }),
}));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en' }) }));
vi.mock('@/hooks/useRtl', () => ({
  useRtl: () => ({ rtl: false, textAlign: 'left', chevronForward: 'chevron-forward', chevronBack: 'chevron-back' }),
}));
vi.mock('@/lib/interactionLog', () => ({ logTap: vi.fn() }));
vi.mock('@/lib/a11y', () => ({ announce: h.announce }));
vi.mock('@/lib/haptics', () => ({ haptics: h.haptics }));
vi.mock('@expo/vector-icons/Ionicons', async () => {
  const { Text } = await import('react-native');
  return { default: ({ name }: { name: string }) => <Text testID={`icon-${name}`} /> };
});
vi.mock('expo-image', async () => {
  const { View } = await import('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
vi.mock('expo-linear-gradient', async () => {
  const { View } = await import('react-native');
  return { LinearGradient: (props: object) => <View {...props} /> };
});
// The sheet draws its content while open, with a close button like the real one.
vi.mock('@/components/SheetModal', async () => {
  const { Pressable, View } = await import('react-native');
  return {
    SheetModal: ({
      visible,
      onClose,
      onDismiss,
      children,
    }: {
      visible: boolean;
      onClose: () => void;
      onDismiss?: () => void;
      children: unknown;
    }) => {
      h.dismiss.current = onDismiss;
      return visible ? (
        <View>
          <Pressable testID="sheet-close" onPress={onClose} />
          {children as never}
        </View>
      ) : null;
    },
  };
});
vi.mock('@/components/TimedWait', async () => {
  const { Text } = await import('react-native');
  return { TimedWait: ({ kind }: { kind: string }) => <Text testID="timed-wait">{kind}</Text> };
});
vi.mock('@/components/recipe/SnapReveal', async () => {
  const { View } = await import('react-native');
  return {
    RevealBox: ({ children, style }: { children?: unknown; style?: object }) => <View style={style}>{children as never}</View>,
    useSnapReveal: () => ({ progress: null, revealing: false, skip: () => undefined }),
  };
});

const recipe = {
  title: 'Creamy pasta',
  servings: 2,
  ingredients: [
    { name: 'pasta', quantity: 200, unit: 'g' },
    { name: 'cream', quantity: 100, unit: 'ml' },
    { name: 'parmesan', quantity: 30, unit: 'g' },
  ],
  instructions: [
    { step: 1, text: 'Boil the pasta.' },
    { step: 2, text: 'Stir in the cream and parmesan.' },
  ],
};

const take = (id: string, name: string, cream: string) => ({
  id,
  name,
  summary: `${name} summary.`,
  key_swaps: [{ old: 'cream', new: cream }],
  recipe: {
    servings: 2,
    ingredients: [
      { name: 'pasta', quantity: 250, unit: 'g' },
      { name: cream, quantity: 100, unit: 'ml' },
    ],
    instructions: [
      { step: 1, text: 'Boil the pasta.' },
      { step: 2, text: `Stir in the ${cream}.` },
    ],
    summary: `${name} summary.`,
  },
});

const takes = [take('t1', 'Cashew cream', 'cashew cream'), take('t2', 'Oat silk', 'oat cream'), take('t3', 'Silken tofu', 'silken tofu')];
const answer: TransformRecipeResult = { status: 'ok', recipe: takes[0].recipe, takes };

const onApply = vi.fn();
const onClose = vi.fn();

function sheet(visible: boolean, extra: Partial<Parameters<typeof RecipeVariantModal>[0]> = {}) {
  return (
    <RecipeVariantModal
      visible={visible}
      jobKey="r1"
      recipeId="r1"
      {...recipe}
      onClose={onClose}
      onApply={onApply}
      {...extra}
    />
  );
}

/** Settles the oldest request still waiting. */
async function answerWith(result: TransformRecipeResult) {
  const next = h.pending.shift();
  if (!next) throw new Error('No request is waiting');
  await act(async () => {
    next.resolve(result);
  });
}

/** Hands the takes so far to the oldest request still waiting, as transformRecipe does while it streams (PIN-206). */
async function takesSoFar(list: typeof takes) {
  const next = h.pending[0];
  if (!next) throw new Error('No request is waiting');
  await act(async () => {
    (next.args[3] as { onTakes: (t: typeof takes) => void }).onTakes(list);
  });
}

beforeAll(() => {
  initI18n('en');
});

beforeEach(() => {
  resetRemixJobsForTests();
  h.pending.length = 0;
  vi.clearAllMocks();
});

describe('RecipeVariantModal: Remix 2.0 (PIN-204)', () => {
  it('asks for three takes, waits on the ring, then shows one card per take', async () => {
    await render(sheet(true));
    await fireEvent.press(screen.getByText('Vegan'));

    expect(h.transformRecipe).toHaveBeenCalledTimes(1);
    expect(h.transformRecipe.mock.calls[0][0]).toBe('vegan');
    expect(h.transformRecipe.mock.calls[0][3]).toEqual({ takes: 3, onTakes: expect.any(Function) });
    expect(screen.getByTestId('timed-wait').props.children).toBe('remix');
    expect(screen.getByText('You can close this. Your remix will be waiting when you come back.')).toBeTruthy();

    await answerWith(answer);

    expect(screen.getByText('Pick your take')).toBeTruthy();
    expect(screen.getByText('Cashew cream')).toBeTruthy();
    expect(screen.getByText('Oat silk')).toBeTruthy();
    expect(screen.getByText('Silken tofu')).toBeTruthy();
    expect(screen.getByText('oat cream instead of cream')).toBeTruthy();
    expect(h.haptics.remixReady).toHaveBeenCalledTimes(1);
    expect(h.announce).toHaveBeenCalledWith('Pick your take: Cashew cream, Oat silk, Silken tofu');
  });

  it('opens a take with what changed and its steps, compares it, and uses it', async () => {
    await render(sheet(true));
    await fireEvent.press(screen.getByText('Vegan'));
    await answerWith(answer);

    await fireEvent.press(screen.getByTestId('remix-take-t2'));
    expect(screen.getByText('Oat silk')).toBeTruthy();
    expect(screen.getByText('Stir in the oat cream.')).toBeTruthy();
    // pasta changed amount, oat cream is new, cream and parmesan are gone.
    expect(screen.getByText('Changed')).toBeTruthy();
    expect(screen.getByText('New')).toBeTruthy();
    expect(screen.getAllByText('Removed')).toHaveLength(2);
    expect(screen.queryByText('Original')).toBeNull();

    await fireEvent.press(screen.getByText('Compare with the original'));
    expect(screen.getByText('Original')).toBeTruthy();
    expect(screen.getByText('This take')).toBeTruthy();
    expect(screen.getByText('Stir in the cream and parmesan.')).toBeTruthy();

    await fireEvent.press(screen.getByText('Use this one'));
    // iOS: the sheet closes first; the take goes onto the recipe once the native sheet has gone away.
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onApply).not.toHaveBeenCalled();
    await act(async () => h.dismiss.current?.());
    expect(onApply).toHaveBeenCalledWith(takes[1].recipe, 'vegan', { kitchenFix: false });
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(h.haptics.remixApplied).toHaveBeenCalledTimes(1);
    expect(getRemixJob('r1')).toBeUndefined();
  });

  it('applies the take after a second if the sheet never reports that it went away (iOS)', async () => {
    vi.useFakeTimers();
    try {
      await render(sheet(true));
      await fireEvent.press(screen.getByText('Vegan'));
      await answerWith(answer);
      await fireEvent.press(screen.getByTestId('remix-take-t2'));
      await fireEvent.press(screen.getByText('Use this one'));
      expect(onApply).not.toHaveBeenCalled();
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(onApply).toHaveBeenCalledTimes(1);
      // A late onDismiss doesn't apply it twice.
      await act(async () => h.dismiss.current?.());
      expect(onApply).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('goes back from a take to all the takes', async () => {
    await render(sheet(true));
    await fireEvent.press(screen.getByText('Vegan'));
    await answerWith(answer);
    await fireEvent.press(screen.getByTestId('remix-take-t1'));
    await fireEvent.press(screen.getByText('All takes'));
    expect(screen.getByText('Pick your take')).toBeTruthy();
  });

  it('can be closed while the remix works, and the takes are waiting when it opens again', async () => {
    const view = await render(sheet(true));
    await fireEvent.press(screen.getByText('Vegan'));
    await fireEvent.press(screen.getByTestId('sheet-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
    await view.rerender(sheet(false));

    await answerWith(answer);
    // Nothing is said in a closed sheet: the recipe page shows "Your remix is ready".
    expect(h.haptics.remixReady).not.toHaveBeenCalled();

    await view.rerender(sheet(true));
    expect(screen.getByText('Pick your take')).toBeTruthy();
    expect(h.transformRecipe).toHaveBeenCalledTimes(1);
  });

  it('reopened while the remix still works, shows the wait again instead of the styles', async () => {
    const view = await render(sheet(true));
    await fireEvent.press(screen.getByText('Vegan'));
    await fireEvent.press(screen.getByTestId('sheet-close'));
    await view.rerender(sheet(false));
    await view.rerender(sheet(true));

    expect(screen.getByTestId('timed-wait')).toBeTruthy();
    expect(screen.queryByText('Vegan')).toBeNull();
  });

  it('says when the remix ran out of time, and Try again sends the same request', async () => {
    await render(sheet(true));
    await fireEvent.changeText(screen.getByLabelText('What should change?'), 'for 2');
    await fireEvent.press(screen.getByText('Remix with this'));
    await answerWith({ status: 'failed', code: 'client_timeout', message: 'The remix took too long. Try again.' });

    expect(screen.getByText('Couldn’t finish the remix in time. Try again.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Try again'));

    expect(h.transformRecipe).toHaveBeenCalledTimes(2);
    // The same request; only the callback for the takes so far is new (PIN-206).
    expect(h.transformRecipe.mock.calls[1].slice(0, 3)).toEqual(h.transformRecipe.mock.calls[0].slice(0, 3));
    const options = (call: number) => h.transformRecipe.mock.calls[call][3] as { takes?: number };
    expect(options(1).takes).toBe(options(0).takes);
    expect(h.transformRecipe.mock.calls[1][2]).toBe('for 2');
    expect(screen.getByTestId('timed-wait')).toBeTruthy();
  });

  it('shows the per-recipe limit without a retry', async () => {
    await render(sheet(true));
    await fireEvent.press(screen.getByText('Vegan'));
    await answerWith({ status: 'failed', code: 'recipe_limit' });

    expect(screen.getByText(/You’ve used all \d+ free remixes for this recipe\./)).toBeTruthy();
    expect(screen.queryByText('Try again')).toBeNull();
    expect(screen.queryByText('Try another option')).toBeNull();
  });

  it('“Make it without these” asks for one take and shows what changed, as before', async () => {
    await render(sheet(true, { presetInstruction: 'Without cream.' }));
    expect(h.transformRecipe).toHaveBeenCalledTimes(1);
    expect(h.transformRecipe.mock.calls[0][2]).toBe('Without cream.');
    expect(h.transformRecipe.mock.calls[0][3]).toEqual({ takes: 1 });

    // A one-take request gets the answer from before PIN-204: just `recipe`.
    await answerWith({ status: 'ok', recipe: takes[1].recipe });
    expect(screen.getByText('What changed')).toBeTruthy();
    expect(screen.getByText('Oat silk summary.')).toBeTruthy();
    expect(screen.queryByText('Pick your take')).toBeNull();

    await fireEvent.press(screen.getByText('Use this version'));
    await act(async () => h.dismiss.current?.());
    expect(onApply).toHaveBeenCalledWith(takes[1].recipe, 'custom', { kitchenFix: true });
  });

  it('a note’s version keeps the note, and says when the sheet has gone (PIN-237)', async () => {
    const onGone = vi.fn();
    await render(sheet(true, { presetInstruction: 'Make it without cream.', presetNote: 'no cream', onGone }));
    await answerWith({ status: 'ok', recipe: takes[1].recipe });
    expect(onGone).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Use this version'));
    await act(async () => h.dismiss.current?.());
    expect(onApply).toHaveBeenCalledWith(takes[1].recipe, 'custom', { kitchenFix: true, note: 'no cream' });
    expect(onGone).toHaveBeenCalledOnce();
  });

  it('a preset reopened while its remix waits does not send it again', async () => {
    const view = await render(sheet(true, { presetInstruction: 'Without cream.' }));
    await fireEvent.press(screen.getByTestId('sheet-close'));
    await view.rerender(sheet(false, { presetInstruction: null }));
    await answerWith({ status: 'ok', recipe: takes[1].recipe });

    await view.rerender(sheet(true, { presetInstruction: 'Without cream.' }));
    expect(h.transformRecipe).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Use this version')).toBeTruthy();
  });
});

describe('RecipeVariantModal: takes as they arrive (PIN-206)', () => {
  it('shows the first take at once, says more are coming, and adds the next one', async () => {
    await render(sheet(true));
    await fireEvent.press(screen.getByText('Vegan'));

    await takesSoFar([takes[0]]);
    expect(screen.queryByTestId('timed-wait')).toBeNull();
    expect(screen.getByText('Pick your take')).toBeTruthy();
    expect(screen.getByText('Cashew cream')).toBeTruthy();
    expect(screen.getByText('More takes on the way…')).toBeTruthy();
    expect(h.haptics.remixReady).toHaveBeenCalledTimes(1);
    expect(h.announce).toHaveBeenCalledWith('Pick your take: Cashew cream');

    await takesSoFar([takes[0], takes[1]]);
    expect(screen.getByText('Oat silk')).toBeTruthy();
    expect(h.announce).toHaveBeenLastCalledWith('New take: Oat silk');

    await answerWith(answer);
    expect(screen.getByText('Silken tofu')).toBeTruthy();
    expect(screen.queryByText('More takes on the way…')).toBeNull();
    expect(h.haptics.remixReady).toHaveBeenCalledTimes(1);
  });

  it('uses a take while the others are still coming, and lets their answer go', async () => {
    await render(sheet(true));
    await fireEvent.press(screen.getByText('Vegan'));
    await takesSoFar([takes[0]]);

    await fireEvent.press(screen.getByTestId('remix-take-t1'));
    await fireEvent.press(screen.getByText('Use this one'));
    await act(async () => h.dismiss.current?.());
    expect(onApply).toHaveBeenCalledWith(takes[0].recipe, 'vegan', { kitchenFix: false });
    expect(getRemixJob('r1')).toBeUndefined();

    await answerWith(answer);
    expect(getRemixJob('r1')).toBeUndefined();
    expect(onApply).toHaveBeenCalledTimes(1);
  });
});

describe('RecipeVariantModal: to share with a pet (PIN-242)', () => {
  const note = /For a pet this is a small treat, not a meal/;

  it('has the pet remixes last, under their own heading', async () => {
    await render(sheet(true));
    const labels = screen.getAllByText(/^(Vegan|Kosher|To share with a pet|Dog-friendly|Cat-friendly)$/).map((text) => text.props.children);
    expect(labels).toEqual(['Vegan', 'Kosher', 'To share with a pet', 'Dog-friendly', 'Cat-friendly']);
    expect(screen.getByRole('header', { name: 'To share with a pet' })).toBeTruthy();
  });

  it('shows the note about pets with the takes and with the open one, next to the one about labels', async () => {
    await render(sheet(true, { notice: 'Always check labels.', allergyInstruction: 'No nuts.' }));
    await fireEvent.press(screen.getByText('Dog-friendly'));
    expect(h.transformRecipe.mock.calls[0][0]).toBe('dog_friendly');
    expect(h.transformRecipe.mock.calls[0][2]).toBe('No nuts.');
    await answerWith(answer);
    expect(screen.getByText(note)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('remix-take-t2'));
    expect(screen.getByText(note)).toBeTruthy();
    expect(screen.getByText(/Always check labels\./)).toBeTruthy();

    await fireEvent.press(screen.getByText('Use this one'));
    await act(async () => h.dismiss.current?.());
    expect(onApply).toHaveBeenCalledWith(takes[1].recipe, 'dog_friendly', { kitchenFix: false });
  });

  it('says nothing about pets with another remix', async () => {
    await render(sheet(true));
    await fireEvent.press(screen.getByText('Vegan'));
    await answerWith(answer);
    await fireEvent.press(screen.getByTestId('remix-take-t1'));
    expect(screen.queryByText(note)).toBeNull();
  });
});

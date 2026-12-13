import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HERO_OVERLAP, HERO_TOP_ROW_OFFSET } from '@/components/recipe/RecipeHero';
import { Skeleton, SkeletonGroup } from '@/components/ui/Skeleton';
import { Tile } from '@/components/ui/Tile';
import { CARD, ROW } from '@/components/RecipeCard';
import { HAIRLINE, Radii } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';

/**
 * The grey outline each page shows while its first data loads (PIN-198). Each copies the sizes of the page it stands
 * for: change them together.
 */

const times = (count: number, draw: (index: number) => ReactNode) => Array.from({ length: count }, (_, i) => draw(i));

/** Recipes as photo cards in a grid, or as rows (RecipeCard). */
export function RecipeCardsSkeleton({
  columns,
  label,
  style,
}: {
  /** 1 for rows. */
  columns: number;
  label?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  return (
    <SkeletonGroup label={label ?? t('a11y.loadingRecipes')} style={style}>
      {columns > 1 ? (
        <View style={{ gap: 12 }}>
          {times(3, (row) => (
            <View key={row} style={{ flexDirection: 'row', gap: 12 }}>
              {times(columns, (column) => (
                <View
                  key={column}
                  style={{
                    flex: 1,
                    borderRadius: CARD.radius,
                    borderWidth: HAIRLINE,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    padding: CARD.frame,
                  }}
                >
                  <Skeleton radius={CARD.photoRadius} style={{ aspectRatio: CARD.photoRatio }} />
                  <View style={{ height: 88, gap: 8, paddingTop: 14, paddingHorizontal: 8 }}>
                    <Skeleton height={14} width="85%" />
                    <Skeleton height={14} width="50%" />
                    <Skeleton height={12} width="30%" style={{ marginTop: 10 }} />
                  </View>
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {times(6, (row) => (
            <Tile key={row} size="md" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 }}>
              <Skeleton width={ROW.photo} height={ROW.photo} radius={Radii.inner} />
              <View style={{ flex: 1, gap: 8 }}>
                <Skeleton height={15} width="75%" />
                <Skeleton height={12} width="45%" />
              </View>
            </Tile>
          ))}
        </View>
      )}
    </SkeletonGroup>
  );
}

/** The Library under its switch: the search field with Filter, the chips, then the recipes. */
export function LibrarySkeleton({ columns }: { columns: number }) {
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Skeleton height={52} radius={18} style={{ flex: 1 }} />
        <Skeleton height={52} width={52} radius={18} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {times(3, (chip) => (
          <Skeleton key={chip} height={44} width={92} radius={Radii.pill} />
        ))}
      </View>
      <RecipeCardsSkeleton columns={columns} />
    </View>
  );
}

/**
 * A recipe: the photo, then the name, the facts and the first ingredients. `immersive` is the recipe's own page, with
 * the photo up to the status bar and `back` over it; otherwise the page has a header and the photo is a tile.
 */
export function RecipeSkeleton({ immersive = false, back }: { immersive?: boolean; back?: ReactNode }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, overflow: 'hidden' }}>
      <SkeletonGroup label={t('a11y.loadingRecipe')}>
        {immersive ? <Skeleton height={380 + insets.top} radius={0} /> : null}
        <View
          style={[
            { gap: 16, paddingHorizontal: 16, paddingTop: 16 },
            immersive
              ? {
                  marginTop: -HERO_OVERLAP,
                  paddingTop: 20,
                  borderTopStartRadius: Radii.tile,
                  borderTopEndRadius: Radii.tile,
                  backgroundColor: colors.background,
                }
              : null,
          ]}
        >
          {immersive ? null : <Skeleton height={260} radius={Radii.tile} />}
          <Tile padding={20} style={{ gap: 14 }}>
            <Skeleton height={28} width="85%" />
            <Skeleton height={28} width="55%" />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {times(4, (fact) => (
                <Skeleton key={fact} height={62} radius={Radii.fact} style={{ flex: 1 }} />
              ))}
            </View>
          </Tile>
          <Tile padding={20} style={{ gap: 18 }}>
            {times(6, (line) => (
              <Skeleton key={line} height={16} width={line % 2 ? '60%' : '80%'} />
            ))}
          </Tile>
        </View>
      </SkeletonGroup>
      {back ? (
        <View style={{ position: 'absolute', start: 0, end: 0, top: insets.top + HERO_TOP_ROW_OFFSET }}>{back}</View>
      ) : null}
    </View>
  );
}

/** The shopping list under its header: two aisles. */
export function ShoppingListSkeleton() {
  const { t } = useTranslation();
  return (
    <SkeletonGroup label={t('a11y.loading')}>
      <View style={{ gap: 14 }}>
        <Skeleton height={116} radius={Radii.tile} />
        {times(2, (aisle) => (
          <Tile key={aisle} padding={20} style={{ gap: 20 }}>
            <Skeleton height={13} width="30%" />
            {times(aisle ? 3 : 4, (item) => (
              <View key={item} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Skeleton width={24} height={24} radius={8} />
                <Skeleton height={16} width={item % 2 ? '45%' : '65%'} />
              </View>
            ))}
          </Tile>
        ))}
      </View>
    </SkeletonGroup>
  );
}

/** The week: a heading per day and its meals. */
export function PlanSkeleton() {
  const { t } = useTranslation();
  return (
    <SkeletonGroup label={t('a11y.loading')} style={{ marginTop: 20 }}>
      <View style={{ gap: 18 }}>
        {times(3, (day) => (
          <View key={day} style={{ gap: 8 }}>
            <Skeleton height={18} width="50%" />
            {times(2, (meal) => (
              <Skeleton key={meal} height={86} radius={18} />
            ))}
          </View>
        ))}
      </View>
    </SkeletonGroup>
  );
}

/** A page of tiles under a settings row: the pantry, the household, the kitchen. */
export function TilesSkeleton({ tiles = 3, style }: { tiles?: number; style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  return (
    <SkeletonGroup label={t('a11y.loading')} style={style}>
      <View style={{ gap: 20 }}>
        {times(tiles, (tile) => (
          <Tile key={tile} padding={20} style={{ gap: 14 }}>
            <Skeleton height={20} width="40%" />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {[96, 72, 112, 84, 64].map((width) => (
                <Skeleton key={width} height={40} width={width} radius={Radii.pill} />
              ))}
            </View>
          </Tile>
        ))}
      </View>
    </SkeletonGroup>
  );
}

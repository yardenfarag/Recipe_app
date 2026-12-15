import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { PictureMaker, type PictureFile } from '@/components/PictureMaker';
import { SheetModal } from '@/components/SheetModal';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { Radii } from '@/components/ui/tokens';
import { captureRecipeShared, captureRecipeShareStarted } from '@/lib/analytics';
import { PICTURE_FONTS } from '@/lib/picture/pictureHtml';
import { shareRecipe } from '@/lib/shareRecipe';
import { dishPictureSpec } from '@shared/lib/picture/dishSpec';
import { DISH_HEIGHT, DISH_WIDTH } from '@shared/lib/picture/drawPicture';
import { pictureFileName } from '@shared/lib/picture/menuSpec';
import { createRecipeShare } from '@shared/lib/supabase/recipeShare';
import { showToast } from '@shared/lib/toast';

type Props = {
  visible: boolean;
  onClose: () => void;
  recipeId: string;
  /** The name on screen, so in the language the cook reads it in. */
  dish: string;
  photo: string;
};

/**
 * A picture of what they cooked, to send to friends (PIN-219): their photo, the dish and Pinch. It is made on the
 * phone, and nothing leaves it before they tap Send. The recipe link is its own button: next to a text, Instagram and
 * WhatsApp on an iPhone can turn a picture down.
 *
 * The system's share sheet opens over this one, which stays, so they can send the picture and then the link.
 */
export function ShareDishSheet({ visible, onClose, ...props }: Props) {
  const { t } = useTranslation();
  return (
    <SheetModal trackId="recipe.share_dish.sheet" visible={visible} onClose={onClose} title={t('recipe.cookPhoto.shareTitle')}>
      {visible ? <Steps {...props} /> : null}
    </SheetModal>
  );
}

function Steps({ recipeId, dish, photo }: Omit<Props, 'visible' | 'onClose'>) {
  const { t } = useTranslation();
  const spec = useMemo(() => dishPictureSpec(dish, photo, PICTURE_FONTS), [dish, photo]);
  // Undefined while it is being made, null when it couldn't be.
  const [picture, setPicture] = useState<PictureFile | null | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<'picture' | 'link' | null>(null);
  const onDone = useCallback((made: PictureFile | null) => setPicture(made), []);

  useEffect(() => captureRecipeShareStarted('photo'), []);

  async function sendPicture() {
    if (!picture || busy) return;
    setBusy('picture');
    try {
      await Sharing.shareAsync(picture.uri, { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: t('recipe.cookPhoto.shareTitle') });
      captureRecipeShared({ kind: 'photo', outcome: 'shared' });
    } catch {
      showToast(t('recipe.shareFailedTitle'), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function sendLink() {
    if (busy) return;
    setBusy('link');
    captureRecipeShareStarted('link');
    try {
      // The cook's own version is marked as one, without saying what changed: they weren't asked here (ADR 042).
      const link = await createRecipeShare(recipeId);
      if (link.status !== 'ok') throw new Error(link.message);
      if ((await shareRecipe({ title: dish, url: link.url })) === 'shared') captureRecipeShared({ kind: 'link', outcome: 'shared' });
    } catch {
      showToast(t('recipe.shareFailedTitle'), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 16 }} showsVerticalScrollIndicator={false}>
      <Text tone="muted">{t('recipe.cookPhoto.shareHint')}</Text>
      {picture === null ? (
        <ErrorState
          title={t('events.share.pictureFailed')}
          trackId="recipe.share_dish.picture_error"
          onRetry={() => {
            setPicture(undefined);
            setAttempt((n) => n + 1);
          }}
        />
      ) : (
        <>
          {picture ? (
            <Image
              source={{ uri: picture.uri }}
              // The file keeps its name when it is made again.
              cachePolicy="none"
              contentFit="cover"
              accessible
              accessibilityLabel={t('recipe.cookPhoto.pictureOf', { dish })}
              style={{ width: '62%', maxWidth: 280, alignSelf: 'center', aspectRatio: DISH_WIDTH / DISH_HEIGHT, borderRadius: Radii.tile }}
            />
          ) : (
            <View
              accessibilityLiveRegion="polite"
              accessible
              accessibilityLabel={t('events.share.making')}
              style={{ width: '62%', maxWidth: 280, alignSelf: 'center' }}
            >
              <PictureMaker key={attempt} spec={spec} fileName={pictureFileName(dish, 'dish', 'jpg')} onDone={onDone} />
              <Skeleton height={400} radius={Radii.tile} />
            </View>
          )}
          <Button size="lg" fullWidth icon="share-outline" trackId="recipe.share_dish.send" disabled={!picture} busy={busy === 'picture'} onPress={() => void sendPicture()}>
            {t('recipe.cookPhoto.sendPicture')}
          </Button>
        </>
      )}
      <View style={{ gap: 10 }}>
        <Text variant="bodySmall" tone="muted">
          {t('recipe.cookPhoto.linkHint')}
        </Text>
        <Button variant="outline" size="lg" fullWidth icon="link-outline" trackId="recipe.share_dish.send_link" busy={busy === 'link'} onPress={() => void sendLink()}>
          {t('recipe.cookPhoto.sendLink')}
        </Button>
      </View>
    </ScrollView>
  );
}

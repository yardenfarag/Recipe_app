import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { EventSkeleton } from '@/components/events/EventMenu';
import { EventMissing, EventPage, EventsFailed } from '@/components/events/EventPage';
import { MenuPreview } from '@/components/events/MenuPreview';
import { PictureMaker, type PictureFile } from '@/components/events/PictureMaker';
import { SettingsSwitchRow } from '@/components/SettingsSwitchRow';
import { Button } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { KitIcon, Radii } from '@/components/ui/tokens';
import { useEvent } from '@/hooks/useEvents';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useThemePreference } from '@/hooks/useThemePreference';
import { captureEventShared } from '@/lib/analytics';
import { PICTURE_FONTS } from '@/lib/picture/pictureHtml';
import { shareRecipe } from '@/lib/shareRecipe';
import { eventDateText } from '@shared/lib/events/eventView';
import type { MenuView } from '@shared/lib/events/menu';
import { toPlanDate } from '@shared/lib/mealPlan/week';
import type { MenuPicture } from '@shared/lib/picture/menuPicture';
import { menuPictureSpec, pictureFileName } from '@shared/lib/picture/menuSpec';
import { eventMenuUrl } from '@shared/lib/supabase/events';
import { showToast } from '@shared/lib/toast';
import type { CookEvent } from '@shared/types/event';

type How = 'picture' | 'link';

/**
 * The menu for the guests (PIN-223): a picture, which is all most of them need, or a link to a page with the dishes
 * and, if the host wants, the whole recipes. Neither shows who the guests are or what they can't eat.
 */
export default function EventShareScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { store, event, loading, failed, retry, view, reading } = useEvent(id);
  const [how, setHow] = useState<How>('picture');

  if (failed) return <EventsFailed onRetry={retry} />;
  if (loading) {
    return (
      <EventPage>
        <EventSkeleton />
      </EventPage>
    );
  }
  if (!event) return <EventMissing />;
  return (
    <EventPage>
      <View style={{ gap: 20 }}>
        <SegmentedControl<How>
          label={t('events.share.title')}
          kind="tabs"
          value={how}
          onChange={setHow}
          fullWidth
          options={[
            { value: 'picture', label: t('events.share.picture'), icon: 'image-outline', trackId: 'events.share.as_picture' },
            { value: 'link', label: t('events.share.link'), icon: 'link-outline', trackId: 'events.share.as_link' },
          ]}
        />
        {how === 'picture' ? (
          <AsPicture event={event} view={view} ready={!reading} />
        ) : (
          <AsLink event={event} view={view} onShare={async (full) => eventMenuUrl(await store!.share(id, full))} />
        )}
      </View>
    </EventPage>
  );
}

function PrivateNote() {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
      <View style={{ paddingTop: 1 }}>
        <KitIcon icon="eye-off-outline" size={16} color={colors.textSecondary} />
      </View>
      <Text variant="caption" tone="muted" style={{ flex: 1 }}>
        {t('events.share.private')}
      </Text>
    </View>
  );
}

function AsPicture({ event, view, ready }: { event: CookEvent; view: MenuView; ready: boolean }) {
  const { t } = useTranslation();
  const { language } = useLanguagePreference();
  const { name, date } = event;
  // Drawn again only when something on it changed, not each time the events are read.
  const key = useMemo(
    () => (ready ? JSON.stringify(menuPictureSpec({ name, date }, view, { language, today: toPlanDate(new Date()), fonts: PICTURE_FONTS, t })) : null),
    [date, language, name, ready, t, view],
  );
  const spec = useMemo(() => (key ? (JSON.parse(key) as MenuPicture) : null), [key]);
  const [made, setMade] = useState<{ key: string; picture: PictureFile | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const done = key != null && made?.key === key ? made : null;
  const picture = done?.picture;
  const onDone = useCallback((next: PictureFile | null) => key && setMade({ key, picture: next }), [key]);

  async function send() {
    if (!picture) return;
    try {
      await Sharing.shareAsync(picture.uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: t('events.share.title') });
      captureEventShared({ kind: 'picture' });
    } catch {
      showToast(t('recipe.shareFailedTitle'), 'error');
    }
  }

  if (done && !picture) {
    return (
      <ErrorState
        title={t('events.share.pictureFailed')}
        trackId="events.share.picture_error"
        onRetry={() => {
          setMade(null);
          setAttempt((n) => n + 1);
        }}
      />
    );
  }
  return (
    <>
      {spec && !done ? <PictureMaker key={`${attempt}|${key}`} spec={spec} fileName={pictureFileName(name)} onDone={onDone} /> : null}
      <Text variant="bodySmall">{t('events.share.pictureHint')}</Text>
      <Button size="lg" fullWidth icon="share-outline" trackId="events.share.send" disabled={!picture} onPress={() => void send()}>
        {t('events.share.send')}
      </Button>
      {picture ? (
        <Image
          source={{ uri: picture.uri }}
          // The file keeps its name when the menu is drawn again.
          cachePolicy="none"
          contentFit="cover"
          accessible
          accessibilityLabel={t('events.share.menuOf', { name })}
          style={{ width: '100%', aspectRatio: picture.width / picture.height, borderRadius: Radii.tile }}
        />
      ) : (
        <View accessibilityLiveRegion="polite" accessible accessibilityLabel={t('events.share.making')}>
          <Skeleton height={420} radius={Radii.tile} />
        </View>
      )}
      <PrivateNote />
    </>
  );
}

function AsLink({ event, view, onShare }: { event: CookEvent; view: MenuView; onShare: (full: boolean) => Promise<string> }) {
  const { t } = useTranslation();
  const { language } = useLanguagePreference();
  const [full, setFull] = useState(event.share?.includeRecipes ?? false);
  const [busy, setBusy] = useState(false);

  function change(next: boolean) {
    setFull(next);
    // Before the link exists there is nothing to change yet.
    if (event.share) {
      onShare(next).catch(() => {
        setFull(!next);
        showToast(t('events.share.linkFailed'), 'error');
      });
    }
  }

  async function send() {
    setBusy(true);
    let url: string;
    try {
      url = await onShare(full);
    } catch {
      showToast(t('events.share.linkFailed'), 'error');
      return;
    } finally {
      setBusy(false);
    }
    const sent = await shareRecipe({ title: event.name, url }).catch(() => 'dismissed' as const);
    if (sent === 'shared') captureEventShared({ kind: full ? 'link_full' : 'link' });
  }

  return (
    <>
      <Text variant="bodySmall">{t('events.share.linkHint')}</Text>
      <SettingsSwitchRow
        label={t('events.share.full')}
        hint={t(full ? 'events.share.fullOn' : 'events.share.fullOff')}
        value={full}
        onToggle={() => change(!full)}
        trackId="events.share.include_recipes"
      />
      <Button size="lg" fullWidth icon="share-outline" trackId="events.share.send_link" busy={busy} onPress={() => void send()}>
        {t('events.share.send')}
      </Button>
      <MenuPreview name={event.name} date={eventDateText(event.date, language, toPlanDate(new Date()))} view={view} full={full} />
      <Text variant="caption" tone="muted">
        {t('events.share.off')}
      </Text>
      <PrivateNote />
    </>
  );
}

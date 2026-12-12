import { t } from 'i18next';
import { Alert } from 'react-native';

/**
 * Questions and notices in the phone's system alert, asked from anywhere (a screen, a hook, plain library code):
 *
 *   if (await askConfirm({ title, message, destructive: true })) remove();
 *   await showNotice({ title, message });
 */

export type ConfirmOptions = {
  title: string;
  message: string;
  /** Defaults to "Continue". */
  confirmLabel?: string;
  /** Defaults to "Cancel". */
  cancelLabel?: string;
  /** The confirm button in the danger colour, for deleting. */
  destructive?: boolean;
};

export type NoticeOptions = {
  title: string;
  message: string;
  /** Defaults to "OK". */
  okLabel?: string;
};

/** Asks a yes-or-no question. Resolves true on the confirm button, false on Cancel. */
export function askConfirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(options.title, options.message, [
      { text: options.cancelLabel ?? t('common.cancel'), style: 'cancel', onPress: () => resolve(false) },
      {
        text: options.confirmLabel ?? t('common.continue'),
        style: options.destructive ? 'destructive' : 'default',
        onPress: () => resolve(true),
      },
    ]);
  });
}

/** Tells the person something with one button. Resolves when they close it. */
export function showNotice(options: NoticeOptions): Promise<void> {
  return new Promise((resolve) => {
    Alert.alert(options.title, options.message, [{ text: options.okLabel ?? 'OK', onPress: () => resolve() }]);
  });
}

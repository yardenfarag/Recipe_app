import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/hooks/useAuth';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { announce } from '@/lib/a11y';
import { getFeedbackContext } from '@/lib/supabase/feedback';
import { supportErrorKey } from '@shared/lib/serverErrors';
import { submitSupportTicket } from '@shared/lib/supabase/supportTickets';
import { showToast } from '@shared/lib/toast';

/** "Pinch got this wrong" under a blocked save: sends the blocked text to support. */
export function ReportBlockedSave({ report }: { report: string }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { language } = useLanguagePreference();
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');

  async function send() {
    setStatus('sending');
    try {
      await submitSupportTicket({
        category: 'bug',
        message: report,
        email: user?.email ?? null,
        context: getFeedbackContext(language),
      });
      setStatus('sent');
      announce(t('recipeEditor.blocked.reported'));
    } catch (error) {
      setStatus('idle');
      showToast(t(supportErrorKey(error) ?? 'recipeEditor.blocked.reportFailed'), 'error');
    }
  }

  if (status === 'sent') {
    return (
      <Text variant="bodySmall" weight="semibold" style={{ marginTop: 6 }}>
        {t('recipeEditor.blocked.reported')}
      </Text>
    );
  }
  return (
    <View style={{ marginTop: 8, gap: 6, alignItems: 'flex-start' }}>
      <Button
        trackId="recipe_editor.report_block"
        variant="outline"
        size="sm"
        busy={status === 'sending'}
        onPress={() => void send()}
      >
        {t('recipeEditor.blocked.report')}
      </Button>
      <Text variant="bodySmall" tone="muted">
        {t('recipeEditor.blocked.reportHint')}
      </Text>
    </View>
  );
}

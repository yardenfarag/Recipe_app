import { View } from 'react-native';

import { KitIcon } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';

/**
 * The kit's tick box: a rounded square, filled with the brand colour once ticked, as on the web
 * (web/components/ui/Checkbox.tsx). Drawn only: the row around it is the checkbox.
 */
export function CheckSquare({ checked }: { checked: boolean }) {
  const { colors } = useThemePreference();
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        width: 24,
        height: 24,
        borderRadius: 7,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: checked ? 0 : 2,
        borderColor: colors.textSecondary,
        backgroundColor: checked ? colors.primary : 'transparent',
      }}
    >
      {checked ? <KitIcon icon="checkmark" size={16} color={colors.onPrimary} /> : null}
    </View>
  );
}

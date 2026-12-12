import { type ReactNode } from 'react';
import { View, type ViewProps } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { MaxContentWidth } from '@/constants/theme';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { useThemePreference } from '@/hooks/useThemePreference';

/** Tab roots: top inset clears the status bar; bottom is owned by the tab bar. */
const TAB_SCREEN_EDGES: Edge[] = ['top', 'left', 'right'];

/** Stack screens without a native header — inset all sides. */
const DEFAULT_EDGES: Edge[] = ['top', 'left', 'right', 'bottom'];

type ScreenProps = ViewProps & {
  children: ReactNode;
  edges?: Edge[];
  /** Bottom inset is handled by the tab bar — use on tab root screens. */
  tabScreen?: boolean;
  /** Skip SafeAreaView — useful when a parent already handles insets. */
  bare?: boolean;
  /** @deprecated Night Market screens are always flat (PIN-177); this does nothing. */
  plain?: boolean;
  /** @deprecated Night Market screens are always flat (PIN-177); this does nothing. */
  dense?: boolean;
  /**
   * Constrain children to MaxContentWidth on medium+ (default true).
   * The background stays full-bleed either way.
   */
  constrainWidth?: boolean;
};

/**
 * A screen's canvas: the pack's flat background colour (Night Market, PIN-177), inside the safe area. Build the
 * screen from kit tiles (src/components/ui/) on top of it.
 */
export function Screen({
  children,
  edges,
  tabScreen,
  bare,
  plain: _plain,
  dense: _dense,
  constrainWidth = true,
  className,
  style,
  ...rest
}: ScreenProps) {
  const { colors } = useThemePreference();
  const { isMediumUp } = useBreakpoint();
  const resolvedEdges = edges ?? (tabScreen ? TAB_SCREEN_EDGES : DEFAULT_EDGES);
  const canvasStyle = { flex: 1, backgroundColor: colors.background };

  // Keep layout classes (items-center, px-*, etc.) on an inner flex child so
  // the SafeAreaView canvas stays full-bleed. Centering on the outer canvas
  // shrinks it to content width — a thin "narrow screen".
  const inner = (
    <View
      className={`flex-1 ${className ?? ''}`}
      style={style}
      {...rest}
    >
      {children}
    </View>
  );

  const body =
    constrainWidth && isMediumUp ? (
      <View style={{ flex: 1, width: '100%', alignItems: 'center' }}>
        <View style={{ flex: 1, width: '100%', maxWidth: MaxContentWidth }}>{inner}</View>
      </View>
    ) : (
      inner
    );

  if (bare) {
    return <View style={canvasStyle}>{body}</View>;
  }

  return (
    <SafeAreaView className="flex-1" edges={resolvedEdges} style={canvasStyle}>
      {body}
    </SafeAreaView>
  );
}

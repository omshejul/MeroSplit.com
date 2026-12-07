import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Appearance, Platform, StyleSheet, useColorScheme, View } from 'react-native';
import { MD3DarkTheme, MD3LightTheme, PaperProvider, ThemeProvider, Text, useTheme, configureFonts } from 'react-native-paper';
import type { MD3Theme } from 'react-native-paper';
import { ToastProvider } from './Toast';
import { savedAppearance, saveAppearance, savedColorFamily, saveColorFamily, savedCurrency, saveCurrency } from './native';
import type { AppearancePreference } from './native';
export type { AppearancePreference } from './native';
import { black, cardLayout, isDarkOnly, lookColors, mobileText, radii, surfaceColors, type ColorFamily, type Palette, type ThemeColors } from './theme';
export type { ColorFamily, Palette } from './theme';
import { useSavedChoice } from './savedChoice';
import { initialBrowserAppearance, initialBrowserColorFamily, syncBrowserTheme } from './browserTheme';
import { useFonts } from 'expo-font';
import { appFontFamily, appFontFaces } from './typography';
import { useWebInteractions } from './useWebInteractions';
import { observeMotionPreference, motionDuration, type MotionPreference } from './motion';
import { formatMoney } from './accounting';
import { DEFAULT_CURRENCY, setDefaultCurrency, type Currency } from './currency';
import PersonAvatar from './Avatar';
import type { ProfilePhoto } from './types';
import { Icon, type IconName } from './Icon';

export { Button } from './Button';
export { IconAction, IconButton } from './IconButton';
export { Icon, type IconName } from './Icon';
export { ErrorText } from './ErrorText';
export { SectionHeading } from './SectionHeading';
export { SettingsRow } from './SettingsRow';
export { default as DateField } from './DateField';

export { radii } from './theme';
export const balanceColor = (value: string | bigint, palette: Palette) =>
  BigInt(value) > 0n ? palette.positive : BigInt(value) < 0n ? palette.negative : palette.muted;
const makeInputColors = (palette: Palette) => ({
  selectionColor: Platform.OS === 'ios' ? palette.accent : palette.line,
  cursorColor: palette.accent,
  selectionHandleColor: palette.accent,
});
export function IconBadge({ name, size = 22, diameter = 36, radius = radii.badge }: { name: IconName; size?: number; diameter?: number; radius?: number }) {
  const { ui } = useUI();
  return (
    <View style={[ui.iconBadge, { width: diameter, height: diameter, borderRadius: radius }]}>
      <Icon name={name} size={size} />
    </View>
  );
}
export function AmountText({ amount, style, ...props }: Omit<React.ComponentProps<typeof Text>, 'children'> & { amount: string }) {
  const { ui } = useUI();
  return (
    <Text {...props} style={[ui.amount, style]}>
      {formatMoney(amount)}
    </Text>
  );
}
function makeTheme({ palette, elevation }: ThemeColors, dark: boolean): MD3Theme {
  const colors = palette,
    onAccent = palette.onAccent,
    [level1, level2, level3, level4, level5] = elevation;
  return {
    ...(dark ? MD3DarkTheme : MD3LightTheme),
    roundness: 3,
    colors: {
      primary: colors.accent,
      onPrimary: onAccent,
      primaryContainer: colors.soft,
      onPrimaryContainer: colors.text,
      secondary: colors.accent,
      onSecondary: onAccent,
      secondaryContainer: colors.soft,
      onSecondaryContainer: colors.text,
      tertiary: colors.accent,
      onTertiary: onAccent,
      tertiaryContainer: colors.soft,
      onTertiaryContainer: colors.text,
      background: colors.background,
      onBackground: colors.text,
      surface: colors.surface,
      onSurface: colors.text,
      surfaceVariant: colors.soft,
      onSurfaceVariant: colors.muted,
      ...surfaceColors[dark ? 'dark' : 'light'],
      outline: colors.outline,
      outlineVariant: colors.line,
      error: colors.error,
      onError: onAccent,
      errorContainer: colors.soft,
      onErrorContainer: colors.error,
      inversePrimary: onAccent,
      shadow: black,
      scrim: black,
      backdrop: colors.scrim,
      elevation: { level0: 'transparent', level1, level2, level3, level4, level5 },
    },
  };
}
type UITheme = MD3Theme & {
  palette: Palette;
  ui: ReturnType<typeof makeUI>;
  inputColors: ReturnType<typeof makeInputColors>;
  appearance: AppearancePreference;
  changeAppearance: (value: AppearancePreference) => Promise<void>;
  colorFamily: ColorFamily;
  changeColorFamily: (value: ColorFamily) => Promise<void>;
  motion: MotionPreference;
  currency: Currency;
  changeCurrency: (value: Currency) => Promise<void>;
};
export function useUI() {
  const { palette, ui, inputColors, dark, appearance, changeAppearance, colorFamily, changeColorFamily, motion, currency, changeCurrency } =
    useTheme<UITheme>();
  return { palette, ui, inputColors, dark, appearance, changeAppearance, colorFamily, changeColorFamily, motion, currency, changeCurrency };
}
function LibraryIcon({ name, color, size }: { name: string; color?: string; size: number }) {
  const { palette } = useUI();
  return <Icon name={name === 'chevron-down' ? 'down' : 'check'} color={color ?? palette.accent} size={size} />;
}
export function UIProvider({ children }: { children: React.ReactNode }) {
  const [fontsLoaded] = useFonts(appFontFaces);
  const system = useColorScheme();
  const [appearance, changeAppearance] = useSavedChoice<AppearancePreference>(initialBrowserAppearance(), savedAppearance, saveAppearance);
  const [colorFamily, changeColorFamily] = useSavedChoice<ColorFamily>(initialBrowserColorFamily(), savedColorFamily, saveColorFamily);
  const [currency, changeCurrency] = useSavedChoice<Currency>(DEFAULT_CURRENCY, savedCurrency, saveCurrency, setDefaultCurrency);
  const [motion, setMotion] = useState<MotionPreference>({ enabled: false, active: false });
  useWebInteractions(motion.enabled);
  useEffect(
    () =>
      observeMotionPreference((value) =>
        setMotion((previous) => (previous.enabled === value.enabled && previous.active === value.active ? previous : value)),
      ),
    [],
  );
  // Native controls and system bars follow the look; leaving Obsidian restores the saved mode.
  useEffect(() => {
    if (Platform.OS !== 'web') Appearance.setColorScheme(isDarkOnly(colorFamily) ? 'dark' : appearance === 'system' ? 'auto' : appearance);
  }, [appearance, colorFamily]);
  const dark = isDarkOnly(colorFamily) || (appearance === 'system' ? system === 'dark' : appearance === 'dark');
  const value = useMemo<UITheme>(() => {
    const colors = lookColors(colorFamily, dark),
      theme = makeTheme(colors, dark);
    return {
      ...theme,
      palette: colors.palette,
      fonts: fontsLoaded ? configureFonts({ config: { fontFamily: appFontFamily } }) : theme.fonts,
      ui: makeUI(colors.palette, fontsLoaded ? appFontFamily : undefined),
      inputColors: makeInputColors(colors.palette),
      appearance,
      changeAppearance,
      colorFamily,
      changeColorFamily,
      currency,
      changeCurrency,
      motion,
      animation: { scale: motion.enabled ? motionDuration.paperScale : 0 },
    };
  }, [dark, appearance, changeAppearance, colorFamily, changeColorFamily, currency, changeCurrency, motion, fontsLoaded]);
  const { background, accent } = value.palette;
  useLayoutEffect(() => syncBrowserTheme(background, dark, accent), [background, dark, accent]);
  // PaperProvider overwrites animation.scale. Its public ThemeProvider also
  // supplies the corrected theme to Portals, without replacing their owner.
  return (
    <PaperProvider theme={value} settings={{ icon: LibraryIcon, rippleEffectEnabled: false }}>
      <ThemeProvider theme={value}>
        <ToastProvider>{children}</ToastProvider>
      </ThemeProvider>
    </PaperProvider>
  );
}
export function Avatar({ name, photo, size = 36, radius }: { name: string; photo?: ProfilePhoto | null; size?: number; radius?: number }) {
  const { ui, palette } = useUI();
  return (
    <PersonAvatar size={size} radius={radius} photo={photo} backgroundColor={palette.soft}>
      <Text style={ui.initials}>
        {name
          .trim()
          .split(/\s+/)
          .map((word) => word[0])
          .join('')
          .slice(0, 2)
          .toUpperCase()}
      </Text>
    </PersonAvatar>
  );
}
const makeUI = (colors: Palette, fontFamily?: string) =>
  StyleSheet.create({
    section: { fontFamily, fontSize: 18, lineHeight: 24, fontWeight: '600', color: colors.text },
    body: { fontFamily, fontSize: 16, lineHeight: 23, color: colors.text },
    caption: { fontFamily, fontSize: 14, lineHeight: 20, color: colors.muted },
    micro: { fontFamily, ...mobileText.micro, color: colors.muted },
    label: { fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '500', color: colors.muted },
    numeric: { fontFamily, fontSize: 32, lineHeight: 40, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
    amount: {
      fontFamily,
      fontSize: 17,
      lineHeight: 24,
      fontWeight: '600',
      color: colors.text,
      fontVariant: ['tabular-nums'],
      flexShrink: 0,
      textAlign: 'right',
    },
    field: {
      fontFamily,
      minHeight: 52,
      paddingHorizontal: 20,
      paddingVertical: 0,
      borderRadius: radii.pill,
      backgroundColor: colors.soft,
      borderWidth: 2,
      borderColor: 'transparent',
      color: colors.text,
      fontSize: 17,
    },
    row: {
      minHeight: 52,
      paddingVertical: 6,
      paddingHorizontal: 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: cardLayout.rowGap,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.line,
    },
    rowBody: { flex: 1, minWidth: 0, gap: 2 },
    rowTitle: { fontFamily, fontSize: 17, lineHeight: 23, fontWeight: '500', color: colors.text },
    rowSub: { fontFamily, fontSize: 14, lineHeight: 20, color: colors.muted },
    iconBadge: { width: 36, height: 36, borderRadius: radii.badge, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
    initials: { fontFamily, fontSize: 17, fontWeight: '600', color: colors.accent },
    notice: {
      fontFamily,
      backgroundColor: colors.surface,
      borderRadius: radii.surface,
      padding: 12,
      color: colors.text,
      fontSize: 14,
      lineHeight: 21,
    },
    success: { color: colors.positive },
    warning: { color: colors.warning },
    error: { fontFamily, color: colors.error, fontSize: 15, lineHeight: 22 },
  });

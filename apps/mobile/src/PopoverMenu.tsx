import React, { useEffect } from 'react';
import { BackHandler, Platform, type ViewStyle } from 'react-native';
import { Menu, Text } from 'react-native-paper';
import { Icon, type IconName } from './Icon';
import { useDialogRegistration } from './KeyboardDialog';
import ListRow from './ListRow';
import { cardLayout, concentricRadius } from './theme';
import { radii, useUI } from './ui';

export const popoverMenuInset = 4;

export function PopoverMenu({ visible, onDismiss, anchor, width = 248, style, children, dismissLabel = 'Cancel' }: {
  visible: boolean; onDismiss: () => void; anchor: React.ReactNode; width?: number; style?: ViewStyle; children: React.ReactNode; dismissLabel?: string;
}) {
  const { palette } = useUI();
  useDialogRegistration(visible);
  useEffect(() => {
    if (!visible || Platform.OS !== 'android') return;
    // Paper handles Escape on web. Its native Back listener lets navigation proceed.
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onDismiss();
      return true;
    });
    return () => subscription.remove();
  }, [visible, onDismiss]);

  return (
    <Menu
      visible={visible}
      onDismiss={onDismiss}
      anchor={anchor}
      anchorPosition="bottom"
      style={style}
      testID={Platform.OS === 'web' ? 'popover-menu' : undefined}
      overlayAccessibilityLabel={dismissLabel}
      contentStyle={{ width, padding: popoverMenuInset, borderRadius: radii.surface, backgroundColor: palette.surface }}
    >
      {children}
    </Menu>
  );
}

export function PopoverMenuItem({ label, icon, selected, destructive, disabled, onPress }: {
  label: string; icon?: IconName; selected?: boolean; destructive?: boolean; disabled?: boolean; onPress: () => void;
}) {
  const { ui, palette } = useUI();
  const color = destructive ? palette.negative : palette.text;
  return (
    <ListRow
      accessibilityRole={selected === undefined ? 'button' : 'radio'}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      divider={false}
      focusRingInset
      disabled={disabled}
      leading={icon && <Icon name={icon} size={20} color={color} />}
      trailing={selected && <Icon name="tick" size={18} color={palette.accent} />}
      style={{ minHeight: 48, paddingHorizontal: cardLayout.rowInset, borderRadius: concentricRadius(radii.surface, popoverMenuInset) }}
      onPress={onPress}
    >
      <Text style={[ui.body, { color }]}>{label}</Text>
    </ListRow>
  );
}

import React, { Children, createContext, isValidElement, useCallback, useContext, useEffect, useRef } from 'react';
import { BackHandler, Platform, View, type ViewStyle } from 'react-native';
import { Menu, Text } from 'react-native-paper';
import { Icon, type IconName } from './Icon';
import { useDialogRegistration } from './KeyboardDialog';
import ListRow from './ListRow';
import { cardLayout, concentricRadius } from './theme';
import { radii, useUI } from './ui';

export const popoverMenuInset = 4;
const iconSize = 20;
const LeadingIconContext = createContext(false);

export function PopoverMenu({ visible, onDismiss, anchor, width = 248, style, children }: {
  visible: boolean; onDismiss: () => void; anchor: React.ReactNode; width?: number; style?: ViewStyle; children: React.ReactNode;
}) {
  const { palette } = useUI();
  const dismissRef = useRef(onDismiss);
  const dismissed = useRef(false);
  dismissRef.current = onDismiss;
  const dismiss = useCallback(() => {
    if (dismissed.current) return;
    dismissed.current = true;
    dismissRef.current();
  }, []);
  useDialogRegistration(visible);
  useEffect(() => {
    dismissed.current = false;
    if (!visible || Platform.OS !== 'android') return;
    // Paper handles Escape on web. Its native Back listener lets navigation proceed.
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      dismiss();
      return true;
    });
    return () => subscription.remove();
  }, [visible, dismiss]);

  const hasIcon = Children.toArray(children).some(child =>
    isValidElement<React.ComponentProps<typeof PopoverMenuItem>>(child) && child.type === PopoverMenuItem && !!child.props.icon);
  return (
    <Menu
      visible={visible}
      onDismiss={dismiss}
      anchor={anchor}
      anchorPosition="bottom"
      style={style}
      overlayAccessibilityLabel="Cancel"
      contentStyle={{ width, padding: popoverMenuInset, borderRadius: radii.surface, backgroundColor: palette.surface }}
    >
      <LeadingIconContext.Provider value={hasIcon}>{children}</LeadingIconContext.Provider>
    </Menu>
  );
}

export function PopoverMenuItem({ label, icon, selected, destructive, disabled, onPress }: {
  label: string; icon?: IconName; selected?: boolean; destructive?: boolean; disabled?: boolean; onPress: () => void;
}) {
  const { ui, palette } = useUI();
  const alignIcons = useContext(LeadingIconContext);
  const color = destructive ? palette.negative : palette.text;
  return (
    <ListRow
      accessibilityLabel={label}
      accessibilityRole={selected === undefined ? 'button' : 'radio'}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      divider={false}
      disabled={disabled}
      leading={icon ? <Icon name={icon} size={iconSize} color={color} /> : alignIcons ? <View style={{ width: iconSize }} /> : undefined}
      trailing={selected && <Icon name="tick" size={18} color={palette.accent} />}
      style={{ minHeight: 48, paddingHorizontal: cardLayout.rowInset, borderRadius: concentricRadius(radii.surface, popoverMenuInset) }}
      onPress={onPress}
    >
      <Text style={[ui.body, { color }]}>{label}</Text>
    </ListRow>
  );
}

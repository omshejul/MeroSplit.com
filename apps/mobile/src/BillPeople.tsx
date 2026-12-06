import RowGroup from './RowGroup';
import React, { useRef, useState } from 'react';
import { Keyboard, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PickerRow } from './PickerRow';
import PeopleSheet from './PeopleSheet';
import { SectionHeading, Icon, type IconName } from './ui';

export default function BillPeople({
  title,
  sheetTitle,
  icon,
  summary,
  inline,
  disabled,
  total,
  count,
  children,
}: {
  title: string;
  sheetTitle?: string;
  icon: IconName;
  summary: string;
  inline: boolean;
  disabled: boolean;
  total?: string;
  count?: number;
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
}) {
  const [open, setOpen] = useState(false);
  const { height } = useWindowDimensions(),
    { top, bottom } = useSafeAreaInsets();
  const trigger = useRef<React.ComponentRef<typeof View>>(null);
  const close = () => {
    Keyboard.dismiss();
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  const content = typeof children === 'function' ? children(close) : children;
  // Finish an open sheet before moving its editor inline after a resize.
  if (inline && !open)
    return (
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Icon name={icon} />
          <SectionHeading>{title}</SectionHeading>
        </View>
        <RowGroup style={{ gap: 10 }}>{content}</RowGroup>
      </View>
    );
  return (
    <>
      <PickerRow
        ref={trigger}
        icon={icon}
        label={title}
        value={summary}
        disabled={disabled}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
      />
      <PeopleSheet
        visible={open}
        onDismiss={close}
        title={sheetTitle ?? (icon === 'people' ? 'Split bill' : title)}
        icon={icon}
        total={total}
        count={count}
        disabled={disabled}
        maxHeight={Math.max(0, height - top - bottom)}
      >
        {content}
      </PeopleSheet>
    </>
  );
}

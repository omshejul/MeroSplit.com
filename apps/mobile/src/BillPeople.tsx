import RowGroup from './RowGroup';
import React, { useRef, useState } from 'react';
import { Keyboard, View } from 'react-native';
import { buttonHeights } from './Button';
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
  requireSelection,
  summaryAction,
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
  requireSelection?: boolean;
  summaryAction?: React.ReactNode;
  children: React.ReactNode | ((close: () => void, inline: boolean) => React.ReactNode);
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<React.ComponentRef<typeof View>>(null);
  const close = () => {
    Keyboard.dismiss();
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  // Finish an open sheet before moving its editor inline after a resize.
  const showInline = inline && !open;
  const content = typeof children === 'function' ? children(close, showInline) : children;
  if (showInline)
    return (
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 10, minHeight: buttonHeights.small, alignItems: 'center' }}>
          <Icon name={icon} />
          <SectionHeading spacing="none" style={{ flex: 1 }}>{title}</SectionHeading>
          {summaryAction && <View>{summaryAction}</View>}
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
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
      />
      <PeopleSheet
        visible={open}
        onDismiss={close}
        title={sheetTitle ?? (icon === 'people' ? 'Split bill' : title)}
        icon={icon}
        total={total}
        count={count}
        disabled={disabled}
        requireSelection={requireSelection}
        summaryAction={summaryAction}
      >
        {content}
      </PeopleSheet>
    </>
  );
}

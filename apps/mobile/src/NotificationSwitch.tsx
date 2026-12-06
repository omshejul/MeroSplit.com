import React, { useEffect, useRef, useState } from 'react';
import { Icon, useUI, type IconName } from './ui';
import { SwitchRow } from './SwitchRow';

export default function NotificationSwitch({
  icon,
  label,
  description,
  checked,
  disabled,
  onChange,
  immediate = true,
}: {
  icon: IconName;
  label: string;
  description?: string;
  checked: boolean;
  disabled: boolean;
  immediate?: boolean;
  onChange: (value: boolean) => void;
}) {
  const { palette } = useUI();
  const [value, setValue] = useState(checked),
    latest = useRef(checked);
  useEffect(() => {
    latest.current = checked;
    setValue(checked);
  }, [checked]);
  function change(next: boolean) {
    if (disabled || next === (immediate ? latest.current : checked)) return;
    if (immediate) {
      latest.current = next;
      setValue(next);
    }
    onChange(next);
  }

  return (
    <SwitchRow
      label={label}
      description={description}
      leading={<Icon name={icon} />}
      value={immediate ? value : checked}
      disabled={disabled}
      onValueChange={change}
      trackColor={{ true: palette.switchOn }}
      thumbColor={undefined}
      onLabelPress={() => change(!(immediate ? latest.current : checked))}
    />
  );
}

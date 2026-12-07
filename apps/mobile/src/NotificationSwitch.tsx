import React, { useEffect, useRef, useState } from 'react';
import { Card } from './Card';
import { Icon, type IconName } from './ui';
import { SwitchRow } from './SwitchRow';

export default function NotificationSwitch({
  icon,
  label,
  description,
  checked,
  disabled,
  onChange,
  immediate = true,
  standalone = false,
}: {
  icon: IconName;
  label: string;
  description?: string;
  checked: boolean;
  disabled: boolean;
  immediate?: boolean;
  standalone?: boolean;
  onChange: (value: boolean) => void;
}) {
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

  const row = (
    <SwitchRow
      label={label}
      description={description}
      icon={standalone ? icon : undefined}
      leading={standalone ? undefined : <Icon name={icon} />}
      value={immediate ? value : checked}
      disabled={disabled}
      onValueChange={change}
      onLabelPress={() => change(!(immediate ? latest.current : checked))}
    />
  );
  return standalone ? <Card list>{row}</Card> : row;
}

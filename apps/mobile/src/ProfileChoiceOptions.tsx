import React from 'react';
import ChoiceGroup from './ChoiceGroup';
import { currencies, type Currency } from './currency';
import { colorFamilies, isDarkOnly } from './theme';
import { useUI, type AppearancePreference, type ColorFamily } from './ui';

export const modes = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

export default function ProfileChoiceOptions({
  currencyOnly,
  disabled,
  onCurrency,
  onColor,
  onMode,
}: {
  currencyOnly: boolean;
  disabled: boolean;
  onCurrency: (value: Currency) => void;
  onColor: (value: ColorFamily) => void;
  onMode: (value: AppearancePreference) => void;
}) {
  const { appearance, currency, colorFamily } = useUI();
  const darkOnly = isDarkOnly(colorFamily);
  if (currencyOnly)
    return (
      <ChoiceGroup
        group="currency"
        options={currencies.map(({ value, symbol, name }) => ({ value, label: `${symbol} ${name} (${value})` }))}
        selected={currency}
        disabled={disabled}
        onChoose={onCurrency}
      />
    );
  return (
    <>
      <ChoiceGroup
        label="Color"
        group="color"
        options={colorFamilies}
        selected={colorFamily}
        disabled={disabled}
        onChoose={onColor}
      />
      <ChoiceGroup
        label="Mode"
        group="mode"
        options={modes}
        selected={appearance}
        disabled={disabled || darkOnly}
        note={darkOnly ? 'Obsidian is always dark. Other colors use this mode.' : undefined}
        onChoose={onMode}
      />
    </>
  );
}

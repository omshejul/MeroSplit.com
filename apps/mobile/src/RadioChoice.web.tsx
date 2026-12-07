import React from 'react';
import { SelectionIndicator } from './SelectionIndicator';
import type { RadioChoiceProps } from './RadioChoice';
import { useUI } from './ui';
import './radioChoice.css';

export default function RadioChoice({ label, value, selected, disabled, onPress, accessibilityLabel = label, group }: RadioChoiceProps) {
  const { palette, ui } = useUI();
  return (
    <label className="mero-radio-choice" data-disabled={disabled || undefined} style={{
      color: palette.text, borderColor: palette.line,
      fontFamily: ui.body.fontFamily, fontSize: ui.body.fontSize, lineHeight: `${ui.body.lineHeight}px`,
    }}>
      <span className="mero-radio-label">{label}</span>
      <input type="radio" name={group} value={value} checked={selected} disabled={disabled} aria-label={accessibilityLabel} onChange={onPress} />
      <span aria-hidden="true" className="mero-radio-indicator" style={{ color: palette.accent }}>
        <SelectionIndicator checked={selected} role="radio" />
      </span>
    </label>
  );
}

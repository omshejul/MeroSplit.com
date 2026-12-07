import React from 'react';
import { useCardRow } from './cardRows';
import { cardLayout, dialogLayout, radioLayout, radii } from './theme';
import { useRowDivider } from './rowDividers';
import { SelectionIndicator } from './SelectionIndicator';
import type { RadioChoiceProps } from './RadioChoice';
import { useUI } from './ui';
import './radioChoice.css';

export default function RadioChoice({ label, value, selected, disabled, onPress, accessibilityLabel = label, group }: RadioChoiceProps) {
  const { palette, ui } = useUI();
  const inset = useCardRow(false);
  const divided = useRowDivider();
  return (
    <label className="mero-radio-choice" data-disabled={disabled || undefined} data-list={inset?.listed || undefined} style={{
      color: palette.text, borderColor: inset?.listed ? palette.outline : palette.line, ...inset?.style,
      '--radio-height': `${inset?.listed ? cardLayout.rowHeight : radioLayout.minHeight}px`,
      '--radio-gap': `${cardLayout.rowGap}px`,
      '--radio-divider': divided ? `${dialogLayout.divider}px` : '0',
      '--radio-divider-start': `${inset?.style.paddingLeft ?? 0}px`,
      '--radio-disabled': radioLayout.disabledOpacity,
      '--radio-pressed': palette.softPressed,
      '--radio-focus': `${radioLayout.focusWidth}px`,
      '--radio-radius': `${radii.pill}px`,
      fontFamily: ui.body.fontFamily, fontSize: ui.body.fontSize, lineHeight: `${ui.body.lineHeight}px`,
    } as React.CSSProperties}>
      <span className="mero-radio-label">{label}</span>
      <input type="radio" name={group} value={value} checked={selected} disabled={disabled} aria-label={accessibilityLabel} onChange={onPress} />
      <span aria-hidden="true" className="mero-radio-indicator" style={{ color: palette.accent }}>
        <SelectionIndicator checked={selected} role="radio" />
      </span>
    </label>
  );
}

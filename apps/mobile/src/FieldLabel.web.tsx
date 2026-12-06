import React from 'react';
import { fieldLabelGap } from './fieldSpacing';
import { appFontFamily } from './typography';
import { useUI } from './ui';

export default function FieldLabel({ nativeID, children }: { nativeID?: string; children: React.ReactNode }) {
  const { ui } = useUI();
  const text = ui.label;
  return React.createElement('label', {
    htmlFor: nativeID,
    style: {
      ...text,
      fontFamily: text?.fontFamily ?? appFontFamily,
      display: 'block',
      marginBottom: fieldLabelGap,
      lineHeight: String(text?.lineHeight ?? ui.label.lineHeight) + 'px',
    } as React.CSSProperties,
  }, children);
}

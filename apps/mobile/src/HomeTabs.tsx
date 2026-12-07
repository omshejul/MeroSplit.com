import FallbackTabLayout from './FallbackTabLayout';
import React from 'react';

export type HomeTabsProps = {
  selected: string;
  busy: boolean;
  onSelect: (tab: string) => void;
  onAddBill: () => void;
  render: (tab: string, bottomPadding?: number) => React.ReactNode;
};

export const usesNativeHomeTabs = false;

export default function HomeTabs({ selected, busy, onSelect, onAddBill, render }: HomeTabsProps) {
  return <FallbackTabLayout selected={selected} busy={busy} onSelect={onSelect} onAddBill={onAddBill} render={render} />;
}

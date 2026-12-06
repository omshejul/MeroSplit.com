// shadcn's Base UI Drawer composition, styled with the existing app tokens.
// https://ui.shadcn.com/docs/components/base/drawer (MIT), adapted 2026-11-01.
import React, { useEffect, useRef, useState } from 'react';
import { Drawer } from '@base-ui/react/drawer';
import RowGroup from './RowGroup';
import { ScrollPrefetch } from './ScrollPrefetch';
import LoadingOverlay from './LoadingOverlay';
import { useDialogRegistration } from './KeyboardDialog';
import { appFontFamily } from './typography';
import { pageGutter } from './pageLayout';
import { SheetActions } from './SheetActions';
import { SheetHeader, sheetHandle } from './SheetHeader';
import { radii, useUI } from './ui';
import type NativeBottomSheet from './BottomSheet';
import './bottomSheet.css';

const snapPoints = [0.65, 1];
export default function BottomSheet({
  visible,
  onDismiss,
  title,
  icon,
  total,
  count,
  disabled,
  requireSelection,
  summaryAction,
  gap = 0,
  children,
}: React.ComponentProps<typeof NativeBottomSheet>) {
  const { palette, ui, motion } = useUI();
  const initialSnapPoint = requireSelection ? 1 : snapPoints[0];
  const [snapPoint, setSnapPoint] = useState<Drawer.Root.SnapPoint | null>(initialSnapPoint);
  const body = useRef<HTMLDivElement>(null);
  const [viewport] = useState(() => ({ bottom: 0, listeners: new Set<() => void>() }));
  const checkPrefetch = () => {
    if (body.current) {
      viewport.bottom = body.current.getBoundingClientRect().bottom;
      viewport.listeners.forEach((check) => check());
    }
  };
  useEffect(() => {
    if (!visible || !body.current) return;
    const observer = new ResizeObserver(checkPrefetch);
    observer.observe(body.current);
    return () => observer.disconnect();
  }, [visible]);
  useDialogRegistration(visible);
  useEffect(() => {
    if (!visible) setSnapPoint(initialSnapPoint);
  }, [visible, initialSnapPoint]);
  const close = () => {
    if (!disabled) onDismiss();
  };
  return (
    <Drawer.Root
      open={visible}
      onOpenChange={(open, event) => {
        if (disabled) event.cancel();
        else if (!open) close();
      }}
      disablePointerDismissal={disabled}
      snapPoints={snapPoints}
      snapPoint={snapPoint}
      onSnapPointChange={setSnapPoint}
    >
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal>
          <Drawer.Backdrop style={{ backgroundColor: palette.scrim }} className="mero-sheet-overlay" data-motion={motion.enabled ? 'on' : 'off'} />
          <Drawer.Viewport className="mero-sheet-viewport">
            <Drawer.Popup
              className="mero-sheet-popup"
              data-motion={motion.enabled ? 'on' : 'off'}
              style={
                {
                  backgroundColor: palette.surface,
                  color: palette.text,
                  fontFamily: appFontFamily,
                  '--sheet-gutter': String(pageGutter) + 'px',
                  '--sheet-radius': `${radii.sheet}px`,
                  '--sheet-outline': palette.outline,
                  '--sheet-accent': palette.accent,
                } as React.CSSProperties
              }
            >
              <header className="mero-sheet-header">
                <div
                  className="mero-sheet-handle"
                  role="separator"
                  tabIndex={0}
                  aria-label="Resize sheet"
                  aria-orientation="horizontal"
                  aria-valuemin={65}
                  aria-valuemax={100}
                  aria-valuenow={snapPoint === 1 ? 100 : 65}
                  onKeyDown={(event) => {
                    if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
                      event.preventDefault();
                      setSnapPoint(event.key === 'ArrowUp' || event.key === 'End' ? 1 : snapPoints[0]);
                    }
                  }}
                >
                  <span style={{ ...sheetHandle, borderRadius: radii.pill }} />
                </div>
                <div className="mero-sheet-heading">
                  {visible && <SheetHeader title={title} icon={icon} total={total} count={count} disabled={disabled}
                    summaryAction={summaryAction} onDone={requireSelection ? undefined : close}
                    webTitle={<Drawer.Title className="mero-sheet-title" style={{
                      color: ui.section.color,
                      fontSize: ui.section.fontSize,
                      lineHeight: `${ui.section.lineHeight}px`,
                      fontWeight: ui.section.fontWeight,
                    }}>{title}</Drawer.Title>} />}
                </div>
              </header>
              <Drawer.Content className="mero-sheet-body" ref={body} onScroll={checkPrefetch}>
                <ScrollPrefetch.Provider value={viewport}>
                  <RowGroup style={{ gap }}>{children}</RowGroup>
                </ScrollPrefetch.Provider>
              </Drawer.Content>
              {visible && requireSelection && (
                <footer className="mero-sheet-footer">
                  <SheetActions count={count} onDone={close} />
                </footer>
              )}
              <LoadingOverlay inline />
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.VirtualKeyboardProvider>
    </Drawer.Root>
  );
}

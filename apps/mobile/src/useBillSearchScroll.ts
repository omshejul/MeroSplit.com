import { useLayoutEffect, useRef, useState } from 'react';
import type { FlatList, LayoutChangeEvent } from 'react-native';
import { pageGutter } from './pageLayout';
import { sectionSpacing } from './theme';

export function billSearchOffset(fieldY: number) {
  return Math.max(0, pageGutter + fieldY - sectionSpacing.below);
}

export function useBillSearchScroll<T>(
  list: React.RefObject<FlatList<T> | null>,
  open: boolean,
  viewportHeight: number | undefined,
  animated: boolean,
) {
  const requested = useRef(false);
  const [fieldY, setFieldY] = useState<number>();
  const offset = fieldY === undefined ? undefined : billSearchOffset(fieldY);

  useLayoutEffect(() => {
    if (!open) {
      requested.current = false;
      setFieldY(undefined);
      return;
    }
    if (!requested.current || offset === undefined || !viewportHeight) return;
    const frame = requestAnimationFrame(() => {
      requested.current = false;
      list.current?.scrollToOffset({ offset, animated });
    });
    return () => cancelAnimationFrame(frame);
  }, [animated, list, offset, open, viewportHeight]);

  return {
    autoFocus: requested.current,
    minHeight: open && offset !== undefined && viewportHeight ? viewportHeight + offset : undefined,
    request() { requested.current = true; },
    onLayout(event: LayoutChangeEvent) { setFieldY(event.nativeEvent.layout.y); },
  };
}

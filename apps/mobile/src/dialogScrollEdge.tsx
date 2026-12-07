import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { dialogLayout } from './theme';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

const ScrollEdge = createContext({ clipped: false, setClipped: (_clipped: boolean) => {} });

export function DialogScrollEdge({ children, clippedOverride }: React.PropsWithChildren<{ clippedOverride?: boolean }>) {
  const [clipped, setClipped] = useState(false);
  return <ScrollEdge.Provider value={{ clipped: clippedOverride ?? clipped, setClipped }}>{children}</ScrollEdge.Provider>;
}

export function useDialogScrollEdge() {
  return useContext(ScrollEdge);
}

export function useDialogScrollMetrics() {
  const { setClipped } = useDialogScrollEdge();
  const metrics = useRef({ offset: 0, view: 0, content: 0 });
  const update = () => {
    const { offset, view, content } = metrics.current;
    setClipped(view > 0 && content - Math.max(0, offset) - view > dialogLayout.divider);
  };
  useEffect(() => () => setClipped(false), [setClipped]);
  return {
    onLayout: (event: LayoutChangeEvent) => { metrics.current.view = event.nativeEvent.layout.height; update(); },
    onContentSizeChange: (_width: number, height: number) => { metrics.current.content = height; update(); },
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      metrics.current.offset = contentOffset.y;
      if (contentSize?.height !== undefined) metrics.current.content = contentSize.height;
      if (layoutMeasurement?.height !== undefined) metrics.current.view = layoutMeasurement.height;
      update();
    },
  };
}

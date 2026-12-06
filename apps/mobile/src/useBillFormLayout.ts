import React, { useEffect, useRef, useState } from 'react';
import { View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useFoldRegions } from './FoldRegions';
import { usableFoldRegion } from './foldGeometry';

export function useBillFormLayout() {
  const { width: windowWidth = 0, height: windowHeight = 0, fontScale = 1 } = useWindowDimensions();
  const [contentFrame, setContentFrame] = useState({ x: 0, width: 0 });
  const formFrame = useRef<React.ComponentRef<typeof View>>(null);
  const regions = useFoldRegions();
  const divisions = regions.filter((region) => region.kind === 'division' && region.frame.height > region.frame.width);
  useEffect(() => {
    formFrame.current?.measureInWindow((x) => setContentFrame((previous) => (previous.x === x ? previous : { ...previous, x })));
  }, [windowWidth, regions]);
  const panel = usableFoldRegion({ x: contentFrame.x, y: 0, width: contentFrame.width, height: windowHeight }, divisions);
  const division = divisions.find(
    (region) => region.frame.x > contentFrame.x && region.frame.x + region.frame.width < contentFrame.x + contentFrame.width,
  );
  const foldGap = division ? Math.max(24, division.frame.width) : 24;
  const firstWidth = division ? division.frame.x - contentFrame.x - (foldGap - division.frame.width) / 2 : (contentFrame.width - 24) / 2;
  const secondWidth = contentFrame.width - firstWidth - foldGap;
  const expanded =
    windowHeight >= 480 &&
    divisions.length <= 1 &&
    (!!division || panel.width === contentFrame.width) &&
    Math.min(firstWidth, secondWidth) >= 320 * Math.max(1, fontScale);
  const constrained = contentFrame.width > 0 && !expanded && panel.width < contentFrame.width;

  function onLayout(event: LayoutChangeEvent) {
    const { width } = event.nativeEvent.layout;
    setContentFrame((previous) => (previous.width === width ? previous : { ...previous, width }));
    formFrame.current?.measureInWindow((x) => setContentFrame((previous) => (previous.x === x ? previous : { ...previous, x })));
  }
  const frameStyle = constrained ? { width: panel.width, marginLeft: panel.x - contentFrame.x } : undefined;
  return { formFrame, frameStyle, expanded, firstWidth, secondWidth, foldGap, onLayout };
}

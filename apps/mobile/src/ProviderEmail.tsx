import React, { useLayoutEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { Text } from 'react-native-paper';
import { useUI } from './ui';

function middleEllipsis(value: string, width: number, measure: (text: string) => number) {
  if (measure(value) <= width) return value;
  const glyphs = typeof Intl.Segmenter === 'function'
    ? [...new Intl.Segmenter().segment(value)].map(({ segment }) => segment)
    : Array.from(value);
  for (let count = glyphs.length - 1; count > 0; count--) {
    const start = glyphs.slice(0, Math.ceil(count / 2)).join('');
    const end = glyphs.slice(glyphs.length - Math.floor(count / 2)).join('');
    const label = `${start}…${end}`;
    if (measure(label) <= width) return label;
  }
  return '…';
}

export default function ProviderEmail({ value }: { value: string }) {
  const { ui } = useUI();
  const span = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(value);
  useLayoutEffect(() => {
    const element = span.current;
    const canvas = element && document.createElement('canvas').getContext('2d');
    if (!element || !canvas) return;
    const update = () => {
      const font = getComputedStyle(element);
      canvas.font = `${font.fontWeight} ${font.fontSize} ${font.fontFamily}`;
      setVisible(middleEllipsis(value, element.clientWidth, text => canvas.measureText(text).width));
    };
    const observer = new ResizeObserver(update);
    observer.observe(element);
    update();
    return () => observer.disconnect();
  }, [value]);

  return (
    <Text selectable numberOfLines={1} ellipsizeMode="middle" style={ui.caption} accessibilityLabel={value}>
      {Platform.OS === 'web' ? <span ref={span} title={value} style={{ display: 'block', whiteSpace: 'nowrap' }}>{visible}</span> : value}
    </Text>
  );
}

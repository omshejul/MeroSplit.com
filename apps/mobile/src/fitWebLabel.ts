// React Native Web supports ellipsis but leaves text fitting to the browser caller.
export function fitWebLabel(node: unknown, fontSize: number, minimumLabelScale = 0.85) {
  const text = node as HTMLElement | null;
  if (!text || text.clientWidth === 0) return;
  text.style.fontSize = `${fontSize}px`;
  const range = text.ownerDocument.createRange();
  range.selectNodeContents(text);
  const labelWidth = range.getBoundingClientRect().width;
  if (labelWidth > text.clientWidth) {
    text.style.fontSize = `${fontSize * Math.max(minimumLabelScale, text.clientWidth / labelWidth)}px`;
  }
}

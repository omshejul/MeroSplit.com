export function measureScreen() {
  const box = ({ x, y, width, height }) => ({ x, y, width, height });
  const roles = { BUTTON: 'button', DIALOG: 'dialog', TR: 'row' };
  const selector = '[data-testid], [role], button, dialog, tr';
  function textMetrics(element) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const lines = new Set();
    const flags = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent.trim()) continue;
      const parent = node.parentElement;
      const css = getComputedStyle(parent);
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter(rect => rect.width && rect.height);
      for (const rect of rects) lines.add(Math.round(rect.top));
      const ownLines = new Set(rects.map(rect => Math.round(rect.top))).size;
      const clamp = Number.parseInt(css.webkitLineClamp, 10);
      const nowrap = css.whiteSpace === 'nowrap' || clamp === 1;
      const ellipsis = css.textOverflow === 'ellipsis' && parent.clientWidth > 0 && parent.scrollWidth > parent.clientWidth + 1
        || Number.isFinite(clamp) && ownLines > clamp && css.overflowY === 'hidden';
      if (nowrap && ownLines > 1 || ellipsis) {
        flags.push({ text: node.textContent.trim(), singleLineWrapped: nowrap && ownLines > 1, clippedWithEllipsis: ellipsis });
      }
    }
    return { lineCount: lines.size, flags };
  }
  return [...document.querySelectorAll(selector)].filter(element => element.checkVisibility({
    checkOpacity: true, checkVisibilityCSS: true,
  })).map(element => {
    const css = getComputedStyle(element);
    return {
      testId: element.getAttribute('data-testid'),
      role: element.getAttribute('role') ?? roles[element.tagName] ?? null,
      label: element.getAttribute('aria-label'),
      box: box(element.getBoundingClientRect()),
      borderRadius: css.borderRadius,
      padding: css.padding,
      fontSize: css.fontSize,
      ...textMetrics(element),
    };
  });
}

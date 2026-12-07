export function measureScreen() {
  const box = ({ x, y, width, height }) => ({ x, y, width, height });
  const roles = { BUTTON: 'button', DIALOG: 'dialog', TR: 'row', INPUT: 'textbox', TEXTAREA: 'textbox' };
  const selector = '[data-testid], [role], button, dialog, tr, input, textarea';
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
  function fieldMetrics(element, css) {
    const content = element.value || element.placeholder;
    if (!content) return { lineCount: 0, flags: [] };
    const mirror = document.createElement('div');
    Object.assign(mirror.style, {
      position: 'absolute', inset: '0 auto auto -10000px', width: css.width, boxSizing: css.boxSizing,
      padding: css.padding, border: css.border, letterSpacing: css.letterSpacing,
      fontFamily: css.fontFamily, fontWeight: css.fontWeight, fontSize: css.fontSize, fontStyle: css.fontStyle, lineHeight: css.lineHeight,
      whiteSpace: element.tagName === 'TEXTAREA' ? 'pre-wrap' : 'nowrap', overflowWrap: css.overflowWrap,
      overflow: 'hidden', textOverflow: css.textOverflow,
    });
    mirror.textContent = content;
    document.body.appendChild(mirror);
    try { return textMetrics(mirror); } finally { mirror.remove(); }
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
      ...(element.matches('input, textarea') ? fieldMetrics(element, css) : textMetrics(element)),
    };
  });
}

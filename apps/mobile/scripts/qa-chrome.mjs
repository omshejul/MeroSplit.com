import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

export async function openChrome(profile) {
  const chrome = process.env.QA_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const child = spawn(chrome, [
    '--headless=new', '--disable-background-networking', '--disable-component-update', '--no-first-run',
    '--no-default-browser-check', '--renderer-process-limit=2', '--disable-sync', '--disable-gpu', '--disable-lcd-text',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let socket;
  async function close() {
    socket?.close();
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      const stopped = once(child, 'exit');
      child.kill();
      await stopped;
    }
  }
  try {
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Chrome did not open a debug port')), 10000);
      let output = '';
      child.stderr.on('data', chunk => {
        output = (output + chunk).slice(-8192);
        const match = output.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`Chrome exited (${code}): ${output}`)); });
    });
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(5000) })).json();
    socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', () => reject(new Error('Chrome debugging socket failed')), { once: true });
    });
  } catch (error) {
    await close();
    throw error;
  }
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (socket.readyState !== WebSocket.OPEN) { reject(new Error('Chrome disconnected')); return; }
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Chrome timed out on ${method}`));
      }, 10000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const value = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (value.exceptionDetails) throw new Error(value.exceptionDetails.exception?.description ?? value.exceptionDetails.text);
    return value.result.value;
  }
  async function until(expression, label) {
    const deadline = Date.now() + 3800;
    do {
      const result = await evaluate(expression);
      if (result) return result;
      await delay(75);
    } while (Date.now() < deadline);
    throw new Error(`Screen did not reach ${label}`);
  }
  return { send, evaluate, until, close };
}

// Evaluated inside the page. Use the control's presented label and let the
// browser handle the control's click and focus behavior.
export function activateControl(label, prefix, field = false) {
  const wanted = label.toLowerCase();
  const selector = field ? 'input, textarea' : 'button, [role="button"], [role="tab"], [role="radio"]';
  for (const element of document.querySelectorAll(selector)) {
    if (element.disabled || element.getAttribute('aria-disabled') === 'true' || element.closest('[aria-hidden="true"]')
        || !element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const labels = [element.getAttribute('aria-label'), element.innerText, element.placeholder].filter(Boolean);
    if (!labels.some(value => prefix ? value.trim().toLowerCase().startsWith(wanted) : value.trim().toLowerCase() === wanted)) continue;
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (field) {
      element.focus();
      element.select();
    } else {
      element.click();
    }
    return true;
  }
  return false;
}

import { validChecks, type Check } from '../../shared/turnstile';
import './turnstile.css';

type Widget = {
  render(div: HTMLElement, options: {
    sitekey: string;
    action: Check;
    size: 'flexible' | 'compact';
    theme: 'dark';
    retry: 'never';
    'response-field': false;
    'refresh-expired': 'manual';
    callback(token: string): void;
    'error-callback'(): void;
    'expired-callback'(): void;
    'timeout-callback'(): void;
  }): string;
  remove(id: string): void;
};
declare global {
  interface Window { turnstile?: Widget }
}
let loading: Promise<Widget> | undefined;
function widget() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  return loading ??= new Promise<Widget>((resolve, reject) => {
    const script = document.createElement('script');
    function failed() {
      clearTimeout(timer);
      script.remove();
      loading = undefined;
      reject(Error('加载验证失败，请检查网络后重试。'));
    }
    const timer = window.setTimeout(failed, 14000);
    script.onload = () => {
      clearTimeout(timer);
      if (window.turnstile) resolve(window.turnstile);
      else failed();
    };
    script.onerror = failed;
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    document.head.append(script);
  });
}

type Pending = { resolve(token: string): void; reject(error: Error): void };
let current: ReturnType<typeof mount> | undefined;

function mount(form: HTMLFormElement, sitekey: string, action: Check) {
  const dialog = form.closest('dialog')!;
  const panel = document.createElement('div');
  panel.className = 'humanCheck';
  panel.setAttribute('aria-label', '人机验证');
  panel.innerHTML = '<div class="humanWidget"></div><div class="humanStatus">' +
    '<span role="status"></span><button type="button" hidden></button></div>';
  form.querySelector('#accountError,#suggestionStatus,[type=submit]')!.before(panel);
  const host = panel.querySelector<HTMLElement>('.humanWidget')!;
  const hint = panel.querySelector('span')!;
  const button = panel.querySelector('button')!;
  let instance: string | undefined, token = '', pending: Pending | undefined;
  let onReady: ((ready: boolean) => void) | undefined;
  let generation = 0, timeout = 0, retry = false;
  const attached = () => panel.isConnected && dialog.open;
  const observe = new MutationObserver(() => { if (!attached()) dispose(); });
  observe.observe(dialog, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
  function reset() {
    generation++;
    clearTimeout(timeout);
    token = '';
    onReady?.(false);
    if (instance) window.turnstile?.remove(instance);
    instance = undefined;
    host.replaceChildren();
  }
  function dispose() {
    observe.disconnect();
    reset();
    panel.remove();
    if (current?.form === form) current = undefined;
    pending?.reject(Error('操作已取消。'));
    pending = undefined;
  }
  function failed(message: string) {
    reset();
    panel.classList.remove('waiting');
    retry = true;
    hint.textContent = message;
    button.textContent = '重新验证';
    button.hidden = false;
    pending?.reject(Error(message));
    pending = undefined;
  }
  function consume() {
    if (!pending || !token) return;
    pending.resolve(token);
    pending = undefined;
    dispose();
  }
  function start() {
    reset();
    retry = false;
    const id = generation;
    hint.textContent = '正在加载验证…';
    button.textContent = '取消验证';
    button.hidden = !pending;
    widget().then(api => {
      if (id !== generation || !attached()) return;
      hint.textContent = '';
      const fresh = () => id === generation && attached();
      const handle = api.render(host, {
        sitekey, action, theme:'dark', size: host.clientWidth < 300 ? 'compact' : 'flexible',
        retry:'never', 'response-field':false, 'refresh-expired':'manual',
        callback(value) {
          if (!fresh()) return;
          if (!value) return failed('验证失败，请重试。');
          token = value;
          if (pending) consume();
          else onReady?.(true);
        },
        'error-callback': () => { if (fresh()) failed('验证加载失败，请检查网络。'); },
        'expired-callback': () => { if (fresh()) failed('验证已过期。'); },
        'timeout-callback': () => { if (fresh()) failed('验证超时。'); },
      });
      if (fresh()) instance = handle;
      else api.remove(handle);
    }).catch(() => {
      if (id === generation) failed('加载验证失败，请检查网络。');
    });
  }
  button.onclick = () => pending ? failed('已取消验证。') : start();
  start();
  return {
    form, sitekey, action, dispose,
    watchReady(listener: (ready: boolean) => void) {
      onReady = listener;
      listener(!!token && !pending && attached());
    },
    takeReady() {
      if (!token || pending || !attached()) return;
      const value = token;
      dispose();
      return value;
    },
    take() {
      return new Promise<string>((resolve, reject) => {
        if (pending || !attached()) return reject(Error('请重新提交。'));
        pending = { resolve, reject };
        if (token) return consume();
        if (retry) start();
        button.hidden = false;
        panel.classList.add('waiting');
        timeout = window.setTimeout(() => failed('验证超时，请重试。'), 120000);
        panel.scrollIntoView({block:'nearest'});
      });
    },
  };
}

function challenge(form: HTMLFormElement, sitekey: string, action: Check) {
  if (current?.form === form && current.action === action && current.sitekey === sitekey) return current;
  current?.dispose();
  return current = mount(form, sitekey, action);
}

// The Worker may still request a fresh challenge if the policy changes mid-form.
export function prepareChecks(form: HTMLFormElement, endpoint: string, onReady?: (ready: boolean) => void) {
  const load = () => fetch(endpoint + '?verification', {
    credentials:'omit', redirect:'error', cache:'no-store', signal:AbortSignal.timeout(5000),
  }).then(response => response.ok ? response.json() : undefined).catch(() => undefined);
  let config = load(), sequence = 0;
  let retry: HTMLButtonElement | undefined;
  return function prepare(action: Check) {
    const id = ++sequence;
    onReady?.(false);
    retry?.remove();
    if (current?.form === form && current.action !== action) current.dispose();
    void config.then(data => {
      if (id !== sequence || !form.isConnected || !form.closest('dialog[open]')) return;
      if (current?.form === form) {
        if (onReady) current.watchReady(onReady);
        return;
      }
      if (validChecks(data?.enabled)) {
        if (!data.enabled.includes(action)) return onReady?.(true);
        if (typeof data.sitekey === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(data.sitekey)) {
          const check = challenge(form, data.sitekey, action);
          if (onReady) check.watchReady(onReady);
          return;
        }
      }
      if (!onReady) return;
      retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'secondary';
      retry.textContent = '验证加载失败，点击重试';
      retry.onclick = () => {
        config = load();
        prepare(action);
      };
      form.querySelector('#accountError')!.before(retry);
    });
  };
}

export function takeReady(action: Check) {
  return current?.action === action ? current.takeReady() : undefined;
}

export async function verifyHuman(sitekey: string, action: Check) {
  const selector = action === 'suggestion' ? '#suggestionForm' : '#accountForm, #batchForm';
  const form = document.querySelector<HTMLFormElement>(selector);
  if (!form?.closest('dialog[open]')) throw Error('请重新打开表单。');
  return challenge(form, sitekey, action).take();
}

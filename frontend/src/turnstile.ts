import type { Check } from '../../shared/turnstile';
import './turnstile.css';

type Widget = {
  render(div: HTMLElement, options: {
    sitekey: string;
    action: Check;
    size: 'flexible' | 'compact';
    theme: 'dark';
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

export function verifyHuman(sitekey: string, action: Check) {
  return new Promise<string>((resolve, reject) => {
    if (document.querySelector('#humanCheck, #priorityNotice[open]')) return reject(Error('请先完成当前提示。'));
    const modal = document.createElement('dialog');
    modal.id = 'humanCheck';
    modal.setAttribute('aria-label', '人机验证');
    modal.innerHTML = '<h2>人机验证</h2><p role="status">正在加载验证…</p><div></div>' +
      '<button type="button" class="secondary">取消</button>';
    document.body.append(modal);
    const host = modal.querySelector('div')!;
    const hint = modal.querySelector('p')!;
    let instance: string | undefined;
    const timeout = window.setTimeout(() => finish('验证超时，请重试。'), 120000);
    function finish(message: string, token?: string) {
      if (!modal.isConnected) return;
      clearTimeout(timeout);
      if (instance) window.turnstile?.remove(instance);
      modal.close();
      modal.remove();
      if (token) resolve(token);
      else reject(Error(message));
    }
    const cancel = () => finish('已取消验证，可以重新提交。');
    modal.querySelector('button')!.onclick = cancel;
    modal.oncancel = cancel;
    modal.showModal();
    widget().then(api => {
      if (!modal.isConnected) return;
      hint.textContent = '请完成下方验证';
      instance = api.render(host, {
        sitekey, action, theme: 'dark', size: host.clientWidth < 300 ? 'compact' : 'flexible',
        callback: token => finish('验证失败，请重试。', token),
        'error-callback': () => finish('验证失败，请检查网络后重试。'),
        'expired-callback': () => finish('验证已过期，请重试。'),
        'timeout-callback': () => finish('验证超时，请重试。'),
      });
    }).catch(() => finish('无法加载人机验证，请检查网络后重试。'));
  });
}

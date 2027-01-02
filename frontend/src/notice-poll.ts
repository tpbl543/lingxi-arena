import { percentage, type PollResult, type PublishedArticle } from '../../shared/publications';

export type PollAccess = { pollReader(): ((id: number, revision: number, choice?: number) => Promise<PollResult>) | null };

function button(label: string, action: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.onclick = action;
  return b;
}

export function renderPoll(container: HTMLElement, article: PublishedArticle, profile: PollAccess, onVoted: () => void) {
  if (!article.id || !article.revision || !article.options) return;
  const { id, revision, options } = article;
  const root = document.createElement('section');
  root.className = 'noticePoll';
  root.setAttribute('aria-label', '单选投票');
  container.append(root);
  const access = profile.pollReader();
  const info = document.createElement('p');
  info.setAttribute('role', 'status');
  let busy = false;
  function choose(selected?: number) {
    info.textContent = '每个账号限投一票，确认后不可更改。管理员可查看投票记录。';
    root.replaceChildren(info);
    options.forEach((label, i) => {
      const option = button(label, () => choose(i));
      option.setAttribute('aria-pressed', String(selected === i));
      option.disabled = !access || busy;
      root.append(option);
    });
    if (!access) {
      const login = button('登录后投票', () => {});
      login.dataset.action = 'signIn';
      root.append(login);
    } else if (selected !== undefined) {
      const confirm = button('确认投票', () => void sync(selected));
      confirm.className = 'pollConfirm';
      root.append(info, confirm);
      info.textContent = '已选「' + options[selected] + '」。确认后不可改票，管理员可查看记录。';
      confirm.scrollIntoView({block:'nearest'});
    }
  }
  async function sync(choice?: number) {
    if (!access || busy) return;
    busy = true;
    info.textContent = choice === undefined ? '正在读取投票…' : '正在提交…';
    root.replaceChildren(info);
    try {
      const result = await access(id, revision, choice);
      busy = false;
      // A confirmed vote still counts if the reader switched notices during submission.
      if (!root.isConnected && choice === undefined) return;
      if (result.choice === null) return choose();
      const counts = result.counts;
      if (counts?.length !== options.length) throw Error('投票结果异常，请重新查询');
      onVoted();
      if (!root.isConnected) return;
      const total = counts.reduce((a,b) => a + b, 0);
      info.textContent = '已投「' + options[result.choice] + '」 · 共 ' + total + ' 票';
      options.forEach((name, i) => {
        const row = document.createElement('div');
        row.className = 'pollResult';
        row.classList.toggle('chosen', i === result.choice);
        const ratio = percentage(counts[i], total);
        row.style.setProperty('--share', ratio);
        const stat = document.createElement('b');
        stat.textContent = counts[i] + ' 票 · ' + ratio;
        row.append((i === result.choice ? '✓ ' : '') + name, stat);
        root.append(row);
      });
      const refresh = button('刷新结果', () => void sync());
      refresh.className = 'pollRefresh';
      root.append(refresh);
    } catch (error) {
      busy = false;
      info.textContent = error instanceof Error ? error.message : '未能确认投票结果';
      root.append(button('重新查询', () => void sync()));
    }
  }
  if (access) void sync();
  else choose();
}

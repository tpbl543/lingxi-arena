import { messageLimits, type InboxItem, type SuggestionReply } from '../../shared/accounts';
import { stamp } from './trend';

type Thread = {
  item: Pick<InboxItem, 'id' | 'title' | 'content' | 'created' | 'replies'>;
  onReply: (reply: SuggestionReply) => void;
};

export function openNotification(
  recipients: ReadonlyMap<number, string>,
  request: <T>(route: string, body?: object) => Promise<T>,
  thread?: Thread,
) {
  const ids = [...recipients.keys()];
  if (!ids.length || ids.length > messageLimits.recipients) return;
  const dialog = document.querySelector<HTMLDialogElement>('#notificationComposer')!;
  const close = dialog.querySelector<HTMLButtonElement>('#closeNotification')!;
  const people = dialog.querySelector('#notificationRecipients')!;
  const history = dialog.querySelector<HTMLOListElement>('#replyHistory')!;
  const form = dialog.querySelector('form')!;
  const title = form.querySelector('input')!;
  const body = form.querySelector('textarea')!;
  const submit = form.querySelector('button')!;
  const status = form.querySelector('output')!;

  function entry(name: string, created: number, text: string) {
    const row = document.createElement('li');
    const heading = document.createElement('strong');
    const time = document.createElement('time');
    const content = document.createElement('div');
    heading.textContent = name;
    time.dateTime = new Date(created).toISOString();
    time.textContent = stamp(created) + ' 北京时间';
    content.textContent = text;
    row.append(heading, time, content);
    history.append(row);
  }
  function lock(busy: boolean) {
    close.disabled = submit.disabled = busy;
    title.readOnly = body.readOnly = busy || submit.hidden;
  }
  form.reset();
  people.replaceChildren();
  for (const [id, name] of recipients) {
    const person = document.createElement('li');
    person.textContent = name + ' #' + id;
    people.append(person);
  }
  history.replaceChildren();
  history.hidden = !thread;
  if (thread) {
    const { title, created, content, replies } = thread.item;
    entry(title, created, content);
    for (const reply of replies ?? []) entry(reply.author === 'player' ? '玩家补充' : '管理员回复', reply.created, reply.body);
  }
  dialog.querySelector('h2')!.textContent = thread ? '回复建议 #' + thread.item.id : '发送定向通知';
  title.closest('label')!.hidden = title.disabled = !!thread;
  title.maxLength = messageLimits.title;
  body.maxLength = messageLimits.body;
  form.querySelector('#notificationLabel')!.textContent = thread ? '回复内容' : '通知正文';
  submit.textContent = thread ? '回复并通知玩家' : '发送给 ' + ids.length + ' 人';
  submit.hidden = false;
  lock(false);
  status.textContent = '';
  close.onclick = () => dialog.close();
  dialog.oncancel = event => {
    if (close.disabled) event.preventDefault();
  };
  dialog.onclose = () => {
    form.reset();
    people.replaceChildren();
    history.replaceChildren();
    form.onsubmit = null;
  };
  form.oninput = () => { status.textContent = ''; };
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled || submit.hidden) return;
    const text = body.value.trim();
    const subject = title.value.trim();
    if (!text || (!thread && !subject)) {
      status.textContent = thread ? '请输入回复内容。' : '请填写通知标题和正文。';
      return;
    }
    if (ids.length > 1 && !confirm('确认向选中的 ' + ids.length + ' 个账号发送「' + subject + '」？')) return;
    lock(true);
    status.textContent = '正在发送…';
    try {
      if (thread) {
        const { reply } = await request<{ reply: SuggestionReply }>('suggestions/reply', {
          id: thread.item.id, body: text,
        });
        thread.onReply(reply);
        entry('管理员回复', reply.created, reply.body);
        history.scrollTop = history.scrollHeight;
        body.value = '';
        status.textContent = '回复已发送，可继续追加。';
      } else {
        const { count } = await request<{ count: number }>('notifications', { ids, title: subject, body: text });
        status.textContent = '已发送给 ' + count + ' 个账号。';
        submit.hidden = true;
      }
    } catch (error) {
      status.textContent = error instanceof Error && 'status' in error
        ? error.message
        : '未能确认发送结果，请核实后再试。';
    } finally {
      lock(false);
      if (thread) body.focus();
      else if (submit.hidden) close.focus();
    }
  };
  dialog.showModal();
  history.scrollTop = history.scrollHeight;
  (thread ? body : title).focus();
}

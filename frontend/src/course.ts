import { chapters, chapterSteps, type Chapter } from '../../shared/training';
import { modeNames } from '../../shared/modes';
import type { Mode } from '../../shared/protocol';
import { CourseProgress, type TrainingAccount } from './course-progress';
import { Lesson } from './training';
import { outlines } from './render/icons';
import './course.css';

const titles = { basics: '基础操作', ...modeNames };
const modes = chapters.filter((id): id is Exclude<Mode,'gift' | 'city' | 'dispatch'> => id !== 'basics');
const symbol = (id: Chapter) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${outlines[id === 'basics' ? 'help' : id]}"/></svg>`;
const close = '<button data-action="back" class="close" aria-label="退出教程">×</button>';
const exit = '<button data-action="courseTree" class="close" aria-label="返回章节">×</button>';
type Actions = {
  show: (title: string, content: string) => void;
  practice: (step: Lesson) => void;
  trial: (mode: Mode) => void;
  guide: (mode: Mode, step: number) => void;
};

export class Course {
  private progress: CourseProgress;
  private chapter: Chapter = 'basics';
  private step = 0;
  private tree: HTMLElement | null = null;
  constructor(
    account: TrainingAccount | null,
    private actions: Actions,
  ) {
    this.progress = new CourseProgress(account, (changed) => {
      if (!this.tree?.closest('dialog[open]')) return;
      if (changed) this.menu();
      else this.tree.querySelector('[role=status]')!.textContent = this.progress.status;
    });
    if (!account) {
      this.menu();
      return;
    }
    this.actions.show('新手教程', close + '<p id="loadingCourse">正在同步账号进度…</p>');
    const loading = document.getElementById('loadingCourse')!;
    // A slow connection must not block practice with cached checkpoints.
    const open = () => {
      if (loading.closest('dialog[open]')) this.menu();
    };
    const timer = window.setTimeout(open, 1500);
    void this.progress.sync().then(() => {
      window.clearTimeout(timer);
      open();
    });
  }
  menu() {
    const get = (id: Chapter) => this.progress.get(id);
    const done = (id: Chapter) => get(id).step === chapterSteps[id];
    const locked = !done('basics') && !get('basics').skipped;
    const label = (id: Chapter) =>
      done(id) ? '已完成' : get(id).skipped ? '已跳过' : get(id).step ? '继续学习' : '开始学习';
    const count = chapters.filter(done).length;
    const node = (id: Chapter) => {
      const row = get(id),
        basic = id === 'basics',
        disabled = locked && !basic ? 'disabled' : '';
      return `<section class="courseNode ${done(id) ? 'learned' : ''}">
     <button data-chapter="${id}" data-mode="${basic ? 'help' : id}" ${disabled}>
      ${symbol(id)}<b>${titles[id]}</b>
      <progress value="${row.step}" max="${chapterSteps[id]}"></progress>
      <span>${disabled ? '待解锁' : label(id)} · ${row.step}/${chapterSteps[id]}</span>
     </button>
     ${basic ? (locked ? '<button data-action="courseSkip">跳过基础篇 →</button>' : '') : `<button data-trial="${id}" data-mode="start" ${disabled}>${row.played ? '✓ 再体验' : '体验一局'} ↗</button>`}
    </section>`;
    };
    this.chapter = 'basics';
    this.actions.show(
      '新手教程',
      close +
        `<div id="courseTree">
   <div class="courseInfo"><b>已学完 ${count} / ${chapters.length} 章</b><span role="status">${this.progress.status}</span></div>
   ${node('basics')}
   <div class="courseBranches">${modes.map(node).join('')}</div>
   <p>${locked ? '学完或跳过基础篇，解锁六种赛制。' : '点章节进入实战演练，完成目标自动保存。已完成的章节可以重练。'} 体验赛由 AI 补位，不计战绩。</p>
  </div>`,
    );
    this.tree = document.getElementById('courseTree')!;
    this.tree.querySelectorAll<HTMLButtonElement>('[data-chapter]').forEach((button) => {
      button.onclick = () => {
        const id = button.dataset.chapter as Chapter;
        this.chapter = id;
        this.step = done(id) ? 0 : get(id).step;
        this.present();
      };
    });
    this.bindTrials();
  }
  private bindTrials() {
    document.querySelectorAll<HTMLButtonElement>('#modal [data-trial]').forEach((button) => {
      button.onclick = () => this.actions.trial(button.dataset.trial as Mode);
    });
  }
  skip() {
    this.progress.mark(this.chapter, { skipped: true });
    this.menu();
  }
  played(mode: Mode) {
    if(mode!=='gift' && mode!=='city' && mode!=='dispatch')this.progress.mark(mode, { played: true });
  }
  checkpoint(step: number) {
    this.step = step;
    this.progress.mark(this.chapter, { step });
  }
  retry() {
    this.present();
  }
  next() {
    this.progress.mark(this.chapter, { step: ++this.step });
    this.present();
  }
  private present() {
    const id = this.chapter,
      total = chapterSteps[id];
    if (this.step === total) {
      this.actions.show(
        titles[id] + ' · 训练完成',
        exit +
          `<section id="courseDone">
    ${symbol(id)}<p>${id === 'basics' ? '六种赛制已解锁，选择感兴趣的章节继续学习。' : '实战演练获胜！接下来可在完整规则下和 AI 打一局，教练会根据战况提示目标。'}</p>
    ${id === 'basics' ? '' : `<button class="primary" data-mode="start" data-trial="${id}">体验一局</button>`}
    <button class="secondary" data-action="courseTree">返回章节</button></section>`,
      );
      this.bindTrials();
      return;
    }
    if (id === 'basics') return this.actions.practice(this.step);
    this.actions.guide(id, this.step);
  }
}

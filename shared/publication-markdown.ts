import MarkdownIt from 'markdown-it';
import type { Article, PublicationKind } from './publications';

// Only this renderer produces article HTML. No raw HTML, embedded media or relative navigation.
const md = new MarkdownIt({ html: false, breaks: true, maxNesting: 20 }).disable('table');
md.renderer.rules.image = (tokens, i) => md.utils.escapeHtml(tokens[i].content);
md.validateLink = url => /^https:\/\//i.test(url);
md.renderer.rules.link_open = (tokens, i, options, _env, renderer) => {
  tokens[i].attrSet('target', '_blank');
  tokens[i].attrSet('rel', 'noopener noreferrer');
  return renderer.renderToken(tokens, i, options);
};

function lines(text: string, numbered: boolean, mapped = true) {
  return text.split('\n').map((line, index) => {
    if (!line.trim()) return '';
    const paragraph = (mapped ? '<p data-line="' + index + '">' : '<p>') + md.renderInline(line) + '</p>';
    return numbered ? '<li>' + paragraph + '</li>' : paragraph;
  }).join('');
}

export function publicationBody(kind: PublicationKind, text: string) {
  const env = {};
  const tokens = md.parse(text, env);
  // Existing releases use one entry per line. Explicit Markdown blocks control their own layout.
  if (tokens.every(t => ['paragraph_open', 'paragraph_close', 'inline'].includes(t.type)) && !/\n\s*\n/.test(text)) {
    return kind === 'release' && text.trim() ? '<ol>' + lines(text, true) + '</ol>' : lines(text, false);
  }
  for (const token of tokens) {
    if (token.map && token.nesting !== -1) token.attrSet('data-line', String(token.map[0]));
  }
  return md.renderer.render(tokens, md.options, env);
}

export function articleMarkup(kind: PublicationKind, article: Pick<Article, 'intro' | 'body' | 'closing'>) {
  const body = publicationBody(kind, article.body);
  return kind === 'notice' ? body : lines(article.intro ?? '', false, false) +
    body + lines(article.closing ?? '', false, false);
}

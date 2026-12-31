import MarkdownIt from 'markdown-it';
import type { Article, PublicationKind } from './publications';

// Only this renderer produces article HTML. No raw HTML, embedded media or relative navigation.
const md = new MarkdownIt({ html: false, breaks: true, maxNesting: 20 });
// The admin CSP blocks inline styles. Keep Markdown's column alignment in CSS.
md.renderer.rules.table_open = (tokens, i, options, _env, renderer) =>
  '<div class="articleTable" tabindex="0">' + renderer.renderToken(tokens, i, options);
md.renderer.rules.table_close = () => '</table></div>\n';
md.renderer.rules.image = (tokens, i) => md.utils.escapeHtml(tokens[i].content);
md.validateLink = url => /^https:\/\//i.test(url);
md.renderer.rules.link_open = (tokens, i, options, _env, renderer) => {
  tokens[i].attrSet('target', '_blank');
  tokens[i].attrSet('rel', 'noopener noreferrer');
  return renderer.renderToken(tokens, i, options);
};

type Release = Pick<Article, 'intro' | 'body' | 'closing' | 'format'>;
function plainLines(text: string, tokens: ReturnType<typeof md.parse>) {
  return tokens.every(t => ['paragraph_open', 'paragraph_close', 'inline'].includes(t.type)) && !/\n\s*\n/.test(text);
}

// Import old line-numbered revisions once into the same source the editor previews.
export function releaseMarkdown(article: Release) {
  const { body, intro, closing } = article;
  if (article.format === 'markdown') return body;
  const paragraphs = (value?: string) => value?.split('\n').filter(line => line.trim()).join('\n\n');
  const content = plainLines(body, md.parse(body, {}))
    ? body.split('\n').filter(line => line.trim()).map((line, i) => (i + 1) + '. ' + line).join('\n')
    : body;
  return [paragraphs(intro), content, paragraphs(closing)].filter(Boolean).join('\n\n');
}

export function publicationBody(kind: PublicationKind, text: string) {
  const env = {};
  const tokens = md.parse(text, env);
  if (kind === 'notice' && plainLines(text, tokens)) {
    return text.split('\n').map((line, i) => line.trim()
      ? '<p data-line="' + i + '">' + md.renderInline(line) + '</p>' : '').join('');
  }
  for (const token of tokens) {
    if (token.type === 'th_open' || token.type === 'td_open') {
      const align = String(token.attrGet('style')).match(/^text-align:(left|center|right)$/)?.[1];
      if (align) token.attrs = [['data-align', align]];
    }
    if (token.map && token.nesting !== -1) token.attrSet('data-line', String(token.map[0]));
  }
  return md.renderer.render(tokens, md.options, env);
}

export function articleMarkup(kind: PublicationKind, article: Release) {
  return publicationBody(kind, kind === 'release' ? releaseMarkdown(article) : article.body);
}

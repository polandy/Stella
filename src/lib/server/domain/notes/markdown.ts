import MarkdownIt from 'markdown-it';
import { MENTION_TOKEN_RE } from '../../../mentions/mentions';
import { hashtagPlugin, type TagRenderEnv } from './markdown-hashtags';

// `html: false` escapes raw HTML and markdown-it's link validation drops unsafe protocols, so no sanitizer dependency is needed; the HTML reaches the client already safe (docs/dev/02 §2.5).

const md = new MarkdownIt({ html: false, linkify: true, breaks: true }).use(hashtagPlugin);

export function renderMarkdown(source: string, env: TagRenderEnv = {}): string {
	return md.render(source, env);
}

const escapeHtml = (s: string): string =>
	s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

/** Renders Markdown, then turns the surviving mention tokens into chips named by `nameOf` (scoped to the viewer, an unseen id a neutral marker); `tags` makes a journal entry's `#words` chips (docs/dev/02 §2.20.1, §2.20.2). */
export function renderMarkdownWithMentions(
	source: string,
	nameOf: (id: string) => string | null,
	tags: TagRenderEnv = {}
): string {
	const html = renderMarkdown(source, { ...tags });
	return html.replace(new RegExp(MENTION_TOKEN_RE.source, 'g'), (_match, id: string) => {
		const name = nameOf(id);
		if (!name) return '<span class="mention mention-unknown">@unknown</span>';
		return `<a class="mention" href="/contacts/${id}">@${escapeHtml(name)}</a>`;
	});
}

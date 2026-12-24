/** The longest idea title the quick field takes. */
export const QUICK_IDEA_TITLE_MAX = 200;

export type QuickIdea =
	{ ok: true; contactId: string; title: string } | { ok: false; error: 'title' | 'person' };

/** What the Christmas card's one-field form posted: a person and a trimmed, bounded title. */
export function readQuickIdea(form: FormData): QuickIdea {
	const title = form.get('title');
	const trimmed = typeof title === 'string' ? title.trim() : '';
	if (trimmed === '' || trimmed.length > QUICK_IDEA_TITLE_MAX) return { ok: false, error: 'title' };
	const contactId = form.get('contactId');
	if (typeof contactId !== 'string' || contactId === '') return { ok: false, error: 'person' };
	return { ok: true, contactId, title: trimmed };
}

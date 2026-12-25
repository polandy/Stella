import type { SortedOut } from './proposals';

// Where one field sends a text (docs/dev/02 §2.28.8): a question is answered, a change is previewed, anything else is a moment to keep.

export type Route = 'ask' | 'preview' | 'nothing';

/** The route of a reading: the question first, then any change (or a part that could not be read), else nothing to change. */
export function routeOf(
	sorted: Pick<SortedOut, 'intent' | 'proposals' | 'notYet' | 'unread'>
): Route {
	if (sorted.intent === 'question') return 'ask';
	if (sorted.proposals.length > 0 || sorted.notYet.length > 0 || sorted.unread > 0)
		return 'preview';
	return 'nothing';
}

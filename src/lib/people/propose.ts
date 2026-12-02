// `?propose=<a>:<b>,…` names pairs to propagate (docs/dev/02 §2.4.1); only pointers, so a hand-written value can never conjure a suggestion.

import { contactSectionPath } from './sections';

const PROPOSE_SEPARATOR = ':';
const PAIR_SEPARATOR = ',';

/** The person page after new links from `contactId` to each of `targetIds`, offering what they imply. */
export function proposeHref(contactId: string, targetIds: readonly string[]): string {
	const pairs = targetIds.map((targetId) => [contactId, targetId].join(PROPOSE_SEPARATOR));
	return contactSectionPath(contactId, 'relationships', `propose=${pairs.join(PAIR_SEPARATOR)}`);
}

/** The pairs a `?propose=` value names, in order; a half pair is skipped. */
export function parseProposePairs(raw: string | null): { a: string; b: string }[] {
	return (raw ?? '').split(PAIR_SEPARATOR).flatMap((pair) => {
		const [a, b] = pair.split(PROPOSE_SEPARATOR);
		return a && b ? [{ a, b }] : [];
	});
}

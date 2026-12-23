import { NO_ITEM } from './person-proposals';
import { isLinkKind, type Proposal, type RelatedKind, type SettledChange } from './proposals';

// A change to a link, a circle or a tag as a proposal (docs/dev/02 §2.28.12); what is on record is weighed later.

/** The change as a row; null without the other person, the word or the name it needs. */
export function relatedRow(
	kind: RelatedKind,
	{ person, other, relation, instead = null, text, day, month, said }: SettledChange,
	today: string,
	index: number
): Proposal | null {
	const base = { ...NO_ITEM, kind, key: String(index), person, said, text: text.trim() };
	if (!isLinkKind(kind)) return base.text ? { ...base, day: null, dated: null } : null;
	if (!other || (kind === 'link' && !relation)) return null;
	return { ...base, other, relation, instead, day, month, dated: { years: [], today } };
}

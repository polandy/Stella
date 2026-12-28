import { NO_ITEM } from './person-proposals';
import { RELATION_TYPES } from './relations';
import { isLinkKind, type Proposal, type RelatedKind, type SettledChange } from './proposals';

// A change to a link, a circle or a tag as a proposal (docs/dev/02 §2.28.12); what is on record is weighed later.

/** The change as a row; null without the other person, the word or the name it needs. */
export function relatedRow(
	kind: RelatedKind,
	{ person, other, relation, instead = null, text, day, month, when, said }: SettledChange,
	today: string,
	index: number
): Proposal | null {
	const base = { ...NO_ITEM, kind, key: String(index), person, said, text: text.trim() };
	if (kind === 'circleRename' || kind === 'circleRole') {
		// The circle, then the new name or the role, as the model wrote them.
		const [circle = '', ...rest] = base.text.split(/\s*->\s*/);
		const renamed = rest.join(' -> ').trim();
		return circle.trim() && renamed
			? { ...base, text: circle.trim(), renamed, day: null, dated: null }
			: null;
	}
	if (!isLinkKind(kind)) return base.text ? { ...base, day: null, dated: null } : null;
	if (!other || (kind === 'link' && !relation)) return null;
	// A family link takes no day, and neither does a removal.
	const takesDay =
		kind === 'linkEnd' || (relation && RELATION_TYPES[relation].category !== 'family');
	const timeLost = takesDay && kind !== 'linkRemove' && !day && when?.trim();
	return {
		...{ ...base, other, relation, instead, day, month, dated: { years: [], today } },
		...(timeLost && { timeLost })
	};
}

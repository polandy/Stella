import type { LinkedPhrase, PersonRef } from '#lib/i18n/linked.js';

// Reasons stay unsaid until the edge knows the reader's language; rules name a builder, never a message key (docs/dev/04 ADR-014).

/** Why a parent link is offered: the parent of one child, who is a sibling of this one; `via` is named twice. */
export const parentThroughSibling = (
	parent: PersonRef,
	via: PersonRef,
	child: PersonRef
): LinkedPhrase<'parent' | 'via' | 'child'> => {
	return (t) => ({
		people: { parent, via, child },
		say: (names) => t('kinship.reason.parentThroughSibling', names)
	});
};

/** Why L3 offers a likely second parent: the parent's partner, and the parent of the child. */
export const partnerOfParent = (
	partner: PersonRef,
	parent: PersonRef,
	child: PersonRef
): LinkedPhrase<'partner' | 'parent' | 'child'> => {
	return (t) => ({
		people: { partner, parent, child },
		say: (names) => t('kinship.reason.partnerOfParent', names)
	});
};

/** Why a worked-out relative is offered, naming everyone the inference ran through. */
export const workedOutThrough = (via: readonly PersonRef[]): LinkedPhrase => {
	return (t) => {
		const people = Object.fromEntries(via.map((person, index) => [`via${index}`, person]));
		return {
			people,
			say: (names) =>
				t('kinship.reason.workedOutThrough', {
					via: via.map((_, index) => names[`via${index}`]!).join(t('contact.relationships.viaAnd'))
				})
		};
	};
};

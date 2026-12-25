import { phrase } from '../../../i18n/phrase';
import { TranslatableError } from '../../../i18n/translatable';
import { CURRENT_RELATIONSHIP_STATUS } from '../../../relationships/status';
import { PARTNER_TYPE_KEYS } from '../../../relationships/type-keys';
import type { TakeBackGuard } from '../contacts/profile';
import { partnershipFactsFrom } from './exclusions';
import type { RelationshipTieReads } from './relationships';
import type { KinshipGraphReads } from './suggestion-review';

/** Thrown when taking a death back would leave the survivor with two partnerships that hold (docs/dev/02 §2.13.6). */
export class TakeBackRefusedError extends TranslatableError {
	constructor(name: string, partner: string) {
		super(
			phrase('errors.relationship.takeBackSurvivorTaken', { name, partner }),
			'TakeBackRefusedError'
		);
	}
}

/** The two reads the guard is made of, both scoped to the viewer. */
export interface TakeBackReads {
	ties: RelationshipTieReads;
	kinship: KinshipGraphReads;
}

/** Refuses while somebody whose tie to `contactId` would hold again has another partnership that holds. */
export function takeBackGuard({ ties, kinship }: TakeBackReads): TakeBackGuard {
	return async (viewer, contactId) => {
		// A tie stored former reads former again, so only the ones stored current come back.
		const returning = (await ties.listForContactVisibleTo(viewer, contactId)).filter(
			(tie) => PARTNER_TYPE_KEYS.includes(tie.typeKey) && tie.status === CURRENT_RELATIONSHIP_STATUS
		);
		if (returning.length === 0) return;
		const graph = await kinship.loadKinshipGraphVisibleTo(viewer);
		const { romanticPairs } = partnershipFactsFrom(graph);
		const nameOf = (id: string) =>
			graph.people.find((person) => person.id === id)?.displayName ?? '';
		for (const { otherContactId: survivor } of returning) {
			const pair = romanticPairs.find(({ a, b }) => a === survivor || b === survivor);
			if (pair) {
				const partner = pair.a === survivor ? pair.b : pair.a;
				throw new TakeBackRefusedError(nameOf(survivor), nameOf(partner));
			}
		}
	};
}

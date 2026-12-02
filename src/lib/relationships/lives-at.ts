import { oneLine, type Housemate } from '../people/home';
import type { CapChoice } from './multi-pick';
import { PARENT_CHILD_TYPE_KEY, PARTNER_TYPE_KEYS } from './type-keys';

// *Lives at …* (docs/dev/02 §2.4): offered ticked, linked not copied; only for people created here and only with exactly one address.

/** What the form knows when it asks. */
export interface LivesAtInput {
	choice: CapChoice | null;
	pickedIds: readonly string[];
	/** The people the picker created during this form, in the order they were made. */
	createdIds: readonly string[];
	/** The homes the person whose page it is lives in. */
	homes: readonly { id: string; value: string; livesWith: readonly Housemate[] }[];
	/** Their own contact fields, of every kind. */
	fields: readonly { id: string; kind: string; value: string }[];
}

/** The offer as the form shows and posts it. */
export interface LivesAtOffer {
	/** `home:<id>` or `field:<id>`, as *Also lives here …* posts which address is shared. */
	address: string;
	line: string;
	/** Who else lives there already, besides the person whose page it is. */
	livesWith: readonly Housemate[];
	/** The new people who would move in, in the order they were picked. */
	newIds: string[];
}

/** Whether the picked people become the subject's children or partner. */
const movesInWith = (choice: CapChoice) =>
	PARTNER_TYPE_KEYS.includes(choice.type.key) ||
	(choice.type.key === PARENT_CHILD_TYPE_KEY && choice.side === 'forward');

export function livesAtOffer(input: LivesAtInput): LivesAtOffer | null {
	if (!input.choice || !movesInWith(input.choice)) return null;
	const newIds = input.pickedIds.filter((id) => input.createdIds.includes(id));
	if (newIds.length === 0) return null;

	const ownAddresses = input.fields.filter((field) => field.kind === 'address');
	if (input.homes.length + ownAddresses.length !== 1) return null;

	const [home] = input.homes;
	if (home) {
		return {
			address: `home:${home.id}`,
			line: oneLine(home.value),
			livesWith: home.livesWith,
			newIds
		};
	}
	const [field] = ownAddresses;
	return { address: `field:${field.id}`, line: oneLine(field.value), livesWith: [], newIds };
}

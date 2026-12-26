import { foldName } from '../immich/match';
import { whoIs } from './person-proposals';
import type { SettledChange } from './proposals';
import type { RawChange } from './reading';
import { resolveWhen } from './when';

// Changes about nobody or about several at once (docs/dev/02 §2.28.14).

/** The person of a change that is about nobody: a present for the stock. */
export const NOBODY_ID = '';

/** A present for the stock is about nobody; its title carries the count. */
export function stockChange(raw: RawChange, today: string): SettledChange[] {
	if (!raw.text) return [];
	return [
		{
			action: 'stock.add',
			person: { status: 'known', id: NOBODY_ID },
			other: null,
			relation: null,
			text: raw.text,
			when: raw.when,
			day: resolveWhen(raw.when, today, 'behind', null).day,
			month: null,
			occasion: null,
			age: null,
			said: raw.text
		}
	];
}

const isWish = ({ action }: SettledChange) => action === 'gift.idea' || action === 'giftGroup.add';

/** One wish of one title for several people is one group, however the model wrote it. */
export function grouped(changes: readonly SettledChange[]): SettledChange[] {
	const wishesOf = (title: string) =>
		changes.filter((one) => isWish(one) && foldName(one.text) === title);
	return changes.flatMap((change): SettledChange[] => {
		if (!isWish(change)) return [change];
		const [first, ...rest] = wishesOf(foldName(change.text));
		if (first !== change) return [];
		const together = rest
			.map((one) => one.person)
			.filter(
				(person, index, all) =>
					whoIs(person) !== whoIs(change.person) &&
					all.findIndex((other) => whoIs(other) === whoIs(person)) === index
			);
		return together.length > 0
			? [{ ...change, action: 'giftGroup.add', together }]
			: [{ ...change, action: 'gift.idea' }];
	});
}

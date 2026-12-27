import { foldName } from '../immich/match';
import { whoIs } from './person-proposals';
import type { SettledChange } from './proposals';
import type { RawChange } from './reading';
import { resolveWhen } from './when';

// Changes about nobody or about several at once (docs/dev/02 §2.28.14).

const ME = /^(me|ich|mir|mich|wir|uns|i|we|us|member|the member)$/i;
export const isMe = (name: string | null) => name !== null && ME.test(name.trim());

export const partsOf = (names: string | null) =>
	names?.split(/\s+(?:und|and|&)\s+|,\s*/).filter(Boolean) ?? [];

/** *Rosa und Ben* as givers: the names, and whether the member gives with them. */
export function giversIn(said: string | null) {
	const parts = partsOf(said);
	const others = parts.filter((part) => !isMe(part));
	return { names: others, withUs: others.length > 0 && others.length < parts.length };
}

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

/** A new circle or a renamed one is about nobody; said only in the member's own words, else dropped without a word. */
export function circleChange(
	raw: RawChange,
	action: 'circle.create' | 'circle.rename',
	own: string
): SettledChange[] {
	const text = raw.text?.trim() ?? '';
	const circle = text.split(/\s*->\s*/)[0] ?? '';
	if (!circle || !` ${foldName(own)} `.includes(` ${foldName(circle)} `)) return [];
	return [
		{
			action,
			person: { status: 'known', id: NOBODY_ID },
			other: null,
			relation: null,
			text,
			when: null,
			day: null,
			month: null,
			occasion: null,
			age: null,
			said: text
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

/** *for X* names who gets, *from Y* who gives: a model that wrote the two the wrong way round is turned. */
export function turnedAssign(raw: RawChange, own: string): RawChange {
	const { person, other } = raw;
	if (!person || !other || /,|&|\s(und|and)\s/.test(other)) return raw;
	const says = (words: string, name: string) =>
		new RegExp(
			`(?<!\\p{L})(${words})\\s+${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`,
			'iu'
		).test(own);
	const turned = says('for|für', other) || says('from|von', person);
	const upright = says('for|für', person) || says('from|von', other);
	return turned && !upright ? { ...raw, person: other, other: person } : raw;
}

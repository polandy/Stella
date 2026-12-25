import type { PartialDate } from '../dates/partial-date';
import { whenDay } from '../when/resolve';
import type { When } from '../when/when';
import type { GiftOccasionPreset, GiftState } from './gifts';
import { isAssigned, type GiverView } from './giver';

// The Gifts card by occasion (docs/dev/02 §2.25.13): who gives what, what is done, what is free.

/** What grouping reads of a gift. */
export interface OccasionGift {
	state: GiftState;
	when: When | null;
	giver: GiverView;
}

/** One occasion's gifts, open first, bought last; `on` null is *Without an occasion*. */
export interface OccasionGroup<T> {
	on: string | null;
	/** For its label: the day's first stored when, else an `on_date` of the day. */
	when: When | null;
	gifts: T[];
}

/** The day a gift is for, if its when names one: a set age, a Christmas, a date. */
export function occasionDayOf(
	gift: Pick<OccasionGift, 'when'>,
	birth: PartialDate | null
): string | null {
	const when = gift.when;
	if (when === null) return null;
	if (when.kind !== 'at_age' && when.kind !== 'christmas_at_age' && when.kind !== 'on_date') {
		return null;
	}
	return whenDay(when, birth)?.on ?? null;
}

/** The day a gift is listed under: its own, or with no time at all its person's next occasion. */
function listedDayOf(
	gift: Pick<OccasionGift, 'when'>,
	birth: PartialDate | null,
	nextDay: string
): string | null {
	return gift.when === null ? nextDay : occasionDayOf(gift, birth);
}

/** The occasion a planned gift's day was. */
export function occasionOf(on: string, when: When | null): GiftOccasionPreset | null {
	if (when?.kind === 'christmas_at_age' || on.endsWith('-12-24')) return 'christmas';
	// With no when the day is the person's next occasion: not Christmas Eve, so their birthday.
	return when === null || when.kind === 'at_age' || when.kind === 'from_age' ? 'birthday' : null;
}

/** Where *Verschenkt* starts: a gift somebody gives on its passed occasion's day, else today with none. */
export function givenDefaults(
	gift: Pick<OccasionGift, 'when' | 'giver'>,
	birth: PartialDate | null,
	today: string,
	nextDay: string
): { on: string; occasion: GiftOccasionPreset | null } {
	const on = isAssigned(gift.giver) ? listedDayOf(gift, birth, nextDay) : null;
	// Before the day it was handed over early, so the day is today's.
	if (on === null || on > today) return { on: today, occasion: null };
	return { on, occasion: occasionOf(on, gift.when) };
}

/** The gifts by occasion, soonest first, none last; null while no gift has a giver or a day. */
export function byOccasion<T extends OccasionGift>(
	gifts: readonly T[],
	birth: PartialDate | null,
	nextDay: string
): OccasionGroup<T>[] | null {
	if (!gifts.some((gift) => isAssigned(gift.giver) || occasionDayOf(gift, birth) !== null))
		return null;
	const groups = new Map<string | null, OccasionGroup<T>>();
	const ordered = [
		...gifts.filter((gift) => gift.state !== 'bought'),
		...gifts.filter((gift) => gift.state === 'bought')
	];
	for (const gift of ordered) {
		const on = listedDayOf(gift, birth, nextDay);
		const group = groups.get(on);
		if (!group) groups.set(on, { on, when: on === null ? null : gift.when, gifts: [gift] });
		else {
			group.gifts.push(gift);
			if (on !== null) group.when ??= gift.when;
		}
	}
	// A day only gifts with no time fall on is headed as `/gifts` heads it.
	for (const group of groups.values()) {
		if (group.on !== null) group.when ??= { kind: 'on_date', on: group.on };
	}
	return [...groups.values()].sort((a, b) =>
		a.on === b.on ? 0 : a.on === null ? 1 : b.on === null ? -1 : a.on < b.on ? -1 : 1
	);
}

/** A group's head count: *2 done · 1 taken · 1 free*. */
export function occasionTally(gifts: readonly Pick<OccasionGift, 'state' | 'giver'>[]): {
	done: number;
	assigned: number;
	free: number;
} {
	const ideas = gifts.filter((gift) => gift.state === 'idea');
	const assigned = ideas.filter((gift) => isAssigned(gift.giver)).length;
	return {
		done: gifts.filter((gift) => gift.state === 'bought').length,
		assigned,
		free: ideas.length - assigned
	};
}

/** Whether the household hands it over itself (D17); joint givers do once one of them is ours. */
export function handsOver(giver: GiverView, householdGivers: ReadonlySet<string>): boolean {
	if (giver.kind === 'none' || giver.kind === 'household') return true;
	if (giver.kind === 'several') return giver.givers.some((one) => handsOver(one, householdGivers));
	return giver.kind === 'person' && householdGivers.has(giver.contactId);
}

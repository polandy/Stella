import { dayParts } from '../dates/calendar';

// A person's occasion is their next birthday, or Christmas Eve when that comes first or no birthday is known (docs/dev/02 §2.25.6).

/** The occasion a person's ideas are for, and how far off it is. */
export interface NextOccasion {
	kind: 'birthday' | 'christmas';
	/** ISO `YYYY-MM-DD`. */
	date: string;
	/** Whole days from today; 0 means today. */
	daysUntil: number;
}

/** An idea as the list needs it: whom it is for. */
export interface IdeaOnList {
	contactId: string;
	contactName: string;
	avatarPhotoId: string | null;
}

/** An upcoming date of the viewer's (`upcomingDates`), of which only birthdays count here. */
export interface DateAhead {
	contactId: string;
	kind: string;
	date: string;
	daysUntil: number;
}

/** One person on the list, their ideas in the order they arrived. */
export interface IdeaGroup<I extends IdeaOnList> {
	contactId: string;
	contactName: string;
	avatarPhotoId: string | null;
	next: NextOccasion;
	ideas: I[];
}

const DAY_MS = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The next Christmas Eve on or after `today` — the evening presents are given (docs/dev/02 §2.25.6). */
export function christmasFrom(today: string): Omit<NextOccasion, 'kind'> {
	const from = dayParts(today);
	if (!from || from.year === null) throw new Error(`Not a calendar day: ${today}`);
	const todayMs = Date.UTC(from.year, from.month - 1, from.day);
	let eve = Date.UTC(from.year, 11, 24);
	if (eve < todayMs) eve = Date.UTC(from.year + 1, 11, 24);
	return { date: iso(eve), daysUntil: Math.round((eve - todayMs) / DAY_MS) };
}

/** One person's next occasion; `datesAhead` is nearest first, so their first birthday there is the next. */
export function nextOccasionFor(
	contactId: string,
	datesAhead: readonly DateAhead[],
	today: string
): NextOccasion {
	const christmas: NextOccasion = { kind: 'christmas', ...christmasFrom(today) };
	const birthday = datesAhead.find(
		(date) => date.kind === 'birthday' && date.contactId === contactId
	);
	return birthday && birthday.daysUntil < christmas.daysUntil
		? { kind: 'birthday', date: birthday.date, daysUntil: birthday.daysUntil }
		: christmas;
}

/** The day of a person's next occasion by their next birthday; one a kept page has passed no longer counts. */
export function nextGiftDay(birthday: string | null, today: string): string {
	const eve = christmasFrom(today).date;
	return birthday !== null && birthday >= today && birthday < eve ? birthday : eve;
}

/** Whoever's occasion comes next first, a shared day by name. */
export function ideaListGroups<I extends IdeaOnList>(
	ideas: readonly I[],
	datesAhead: readonly DateAhead[],
	today: string
): IdeaGroup<I>[] {
	const groups = new Map<string, IdeaGroup<I>>();
	for (const idea of ideas) {
		const group = groups.get(idea.contactId);
		if (group) {
			group.ideas.push(idea);
			continue;
		}
		groups.set(idea.contactId, {
			contactId: idea.contactId,
			contactName: idea.contactName,
			avatarPhotoId: idea.avatarPhotoId,
			next: nextOccasionFor(idea.contactId, datesAhead, today),
			ideas: [idea]
		});
	}
	return [...groups.values()].sort(
		(a, b) => a.next.daysUntil - b.next.daysUntil || a.contactName.localeCompare(b.contactName)
	);
}

/** What the list shows of the ideas still waiting for their time (§2.25.8), and how many it hides. */
export function foldWaiting<
	I extends { whenState: { kind: string } | null },
	G extends { ideas: I[] }
>(groups: readonly G[], showWaiting: boolean): { groups: G[]; hidden: number } {
	let hidden = 0;
	const shown = groups.flatMap((group) => {
		const due = group.ideas.filter((idea) => idea.whenState?.kind !== 'waiting');
		const waiting = group.ideas.filter((idea) => idea.whenState?.kind === 'waiting');
		if (!showWaiting) hidden += waiting.length;
		const ideas = showWaiting ? [...due, ...waiting] : due;
		return ideas.length ? [{ ...group, ideas }] : [];
	});
	return { groups: shown, hidden };
}

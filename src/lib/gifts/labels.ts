import { dayLabel, type DateLanguage } from '../dates/labels';
import type { Translate } from '../i18n/translate';
import { isGiftOccasionPreset, type GiftState } from './gifts';
import type { GiverView, SingleGiverView } from './giver';
import type { NextOccasion } from './idea-list';
import type { StockOccasion } from './stock-assign';
import { whenChip } from '../when/labels';
import type { When } from '../when/when';

/** The occasion as the reader reads it. */
export function occasionLabel(t: Translate, occasion: string): string {
	return isGiftOccasionPreset(occasion) ? t(`gifts.occasion.${occasion}`) : occasion;
}

/** *Added 3 October 2026*, the reader's day in their time zone. */
export function addedLabel(lang: DateLanguage, createdAt: number, timeZone: string): string {
	// en-CA writes the calendar day as YYYY-MM-DD.
	const day = new Date(createdAt).toLocaleDateString('en-CA', { timeZone });
	return lang.t('gifts.addedOn', { day: dayLabel(lang, day) });
}

/** *Idea*, *Bought*, *Given on …*, *Received on …*: how a search hit names the gift (docs/dev/02 §2.9). */
export function stateLabel(
	lang: DateLanguage,
	gift: { state: GiftState; givenOn: string | null }
): string {
	if (gift.state === 'bought') return lang.t('gifts.state.bought');
	if (gift.state === 'idea' || gift.givenOn === null) return lang.t('gifts.state.idea');
	return lang.t(`gifts.state.${gift.state}`, { day: dayLabel(lang, gift.givenOn) });
}

/** *Birthday in 12 days · 11 Nov*, *Christmas tomorrow · 24 Dec* (docs/dev/02 §2.25.6). */
export function nextOccasionLabel(lang: DateLanguage, next: NextOccasion): string {
	const when =
		next.daysUntil === 0
			? lang.t('common.today')
			: next.daysUntil === 1
				? lang.t('common.tomorrow')
				: lang.t('dates.inDays', { days: next.daysUntil });
	// The ISO day is read as UTC midnight, so it is formatted in UTC too: never the day before.
	const day = new Date(next.date).toLocaleDateString(lang.intlLocale, {
		day: 'numeric',
		month: 'short',
		timeZone: 'UTC'
	});
	return lang.t('gifts.list.next', { occasion: lang.t(`gifts.occasion.${next.kind}`), when, day });
}

/** A piece of a giver phrase: plain text, or a person's name that links to their page. */
export interface GiverSegment {
	text: string;
	contactId?: string;
}

/** Stands in for one name while the translated phrase is built, so the name can be cut back out. */
const NAME_MARK = '\u0001';

/** A phrase built with `names` as marks, cut into text and the names it held, each linking where known. */
function segmentsOf(phrase: string, names: readonly GiverSegment[]): GiverSegment[] {
	return phrase
		.split(new RegExp(`${NAME_MARK}(\\d+)${NAME_MARK}`))
		.map((piece, at): GiverSegment | null => {
			if (at % 2 === 0) return piece === '' ? null : { text: piece };
			const name = names[Number(piece)];
			return name?.contactId === undefined
				? { text: name?.text ?? '' }
				: { text: name.text, contactId: name.contactId };
		})
		.filter((segment) => segment !== null);
}

const markOf = (at: number) => `${NAME_MARK}${at}${NAME_MARK}`;

/** In pieces so each person can be a link; null when nobody is named or on a received gift. */
export function giverSegments(
	t: Translate,
	giver: GiverView,
	state: GiftState
): GiverSegment[] | null {
	if (giver.kind === 'none' || state === 'received') return null;
	const tense = state === 'given' ? 'gave' : 'gives';
	if (giver.kind === 'several') {
		const parts = giver.givers.map((one) => partOf(t, one, tense));
		const names = joinNames(
			t,
			parts.map((_, at) => markOf(at))
		);
		return segmentsOf(t(`gifts.giver.${tense}.several`, { names }), parts);
	}
	if (giver.kind === 'person' || giver.kind === 'left') {
		return segmentsOf(t(`gifts.giver.${tense}.person`, { name: markOf(0) }), [
			partOf(t, giver, tense)
		]);
	}
	return [{ text: t(`gifts.giver.${tense}.${giver.kind}`) }];
}

/** *Together with Andy*, in pieces; null when they give it alone. */
export function togetherSegments(
	t: Translate,
	others: readonly SingleGiverView[]
): GiverSegment[] | null {
	if (others.length === 0) return null;
	const parts = others.map((one) => partOf(t, one, 'gave'));
	const names = joinNames(
		t,
		parts.map((_, at) => markOf(at))
	);
	return segmentsOf(t('gifts.gives.with', { names }), parts);
}

const textOf = (segments: GiverSegment[] | null) =>
	segments === null ? null : segments.map((segment) => segment.text).join('');

/** *Sandra schenkt* open, *von Sandra* given; null when nobody is named or on a received gift. */
export function giverLabel(t: Translate, giver: GiverView, state: GiftState): string | null {
	return textOf(giverSegments(t, giver, state));
}

/** *Together with Andy*, on the row of one who gives it with others; null when they give it alone. */
export function togetherLabel(t: Translate, others: readonly SingleGiverView[]): string | null {
	return textOf(togetherSegments(t, others));
}

/** One of several givers as it reads inside *Julia und Andy*: the household as *wir* or *uns*. */
function partOf(t: Translate, giver: SingleGiverView, tense: 'gave' | 'gives'): GiverSegment {
	if (giver.kind === 'person') return { text: giver.name, contactId: giver.contactId };
	if (giver.kind === 'left') return { text: giver.name };
	return { text: t(`gifts.giver.part.${tense}.${giver.kind}`) };
}

/** *A*, *A und B*, *A, B und C*. */
function joinNames(t: Translate, names: string[]): string {
	const last = names[names.length - 1] ?? '';
	return names.length < 2
		? last
		: t('gifts.giver.and', { head: names.slice(0, -1).join(', '), last });
}

const DAY_MS = 86_400_000;

/** An occasion's heading (§2.25.13): *Christmas 2026* · *in 34 days · 24 Dec*, or *Without an occasion*. */
export function occasionHeading(
	lang: DateLanguage,
	group: { on: string | null; when: When | null },
	today: string
): { title: string; near: string | null } {
	if (group.on === null || group.when === null) {
		return { title: lang.t('gifts.byOccasion.none'), near: null };
	}
	const title = group.on.endsWith('-12-24')
		? lang.t('when.christmas', { year: group.on.slice(0, 4) })
		: whenChip(lang, group.when);
	const days = Math.round((Date.parse(group.on) - Date.parse(today)) / DAY_MS);
	if (days < 0) return { title, near: lang.t('when.chip.passed') };
	if (days === 0) return { title, near: lang.t('when.chip.today') };
	const ahead = days === 1 ? lang.t('when.chip.tomorrow') : lang.t('dates.inDays', { days });
	return { title, near: `${ahead} · ${shortDay(lang, group.on)}` };
}

/** *24 Dec*: the ISO day is read as UTC midnight, so it is formatted in UTC too, never the day before. */
const shortDay = (lang: DateLanguage, on: string) =>
	new Date(on).toLocaleDateString(lang.intlLocale, {
		day: 'numeric',
		month: 'short',
		timeZone: 'UTC'
	});

/** A passed occasion's chip on *Record given…* (§2.25.14): *Christmas 2026 · 24 Dec*; *Birthday* without an age. */
export function pastOccasionChip(
	lang: DateLanguage,
	past: { on: string; when: When | null }
): { title: string; day: string } {
	const title =
		past.when === null
			? lang.t('gifts.occasion.birthday')
			: occasionHeading(lang, { on: past.on, when: past.when }, past.on).title;
	return { title, day: shortDay(lang, past.on) };
}

/** *Already given: “Teapot” on 12 October 2023 (Birthday), from Sandra.* — the hint under a typed title (§2.25.2). */
export function alreadyGivenLabel(
	lang: DateLanguage,
	gift: { title: string; givenOn: string | null; occasion: string | null; giver: GiverView }
): string {
	return lang.t('gifts.form.alreadyGiven', {
		title: gift.title,
		day: gift.givenOn === null ? '' : dayLabel(lang, gift.givenOn),
		occasion: gift.occasion ? occasionLabel(lang.t, gift.occasion) : null,
		giver: giverLabel(lang.t, gift.giver, 'given')
	});
}

/** A dated gift's story label: *Given*, *Received*, or *Received from Sandra* where someone other than the household gave it (§2.25.3). */
export function storyGiftLabel(
	t: Translate,
	state: 'given' | 'received',
	giver: GiverView
): string {
	const from =
		state === 'given' && giver.kind !== 'household' ? giverLabel(t, giver, 'given') : null;
	return from === null ? t(`gifts.story.${state}`) : t('gifts.story.receivedFrom', { from });
}

/** *Birthday · 14 Feb 2027*, *Christmas · 24 Dec 2026*: what a present from the stock would be for; null for *now*. */
export function stockOccasionLabel(
	lang: DateLanguage,
	{ occasion, on }: { occasion: StockOccasion; on: string | null }
): string | null {
	if (occasion === 'now' || on === null) return null;
	const day = { day: dayLabel(lang, on) };
	return occasion === 'birthday'
		? lang.t('gifts.stock.assign.birthdayOn', day)
		: lang.t('gifts.stock.assign.christmasOn', day);
}

/** The line under somebody coming up: *Birthday · 14 Feb 2027 · turns 8*. */
export function comingUpLabel(
	lang: DateLanguage,
	near: { occasion: StockOccasion; on: string; turns: number | null }
): string {
	const turns =
		near.turns === null ? null : lang.t('gifts.stock.assign.turns', { age: near.turns });
	return [stockOccasionLabel(lang, near), turns].filter(Boolean).join(' · ');
}

/** The ages printed on a box (*6+*, *3–5*); null where it says none. */
export function agesLabel(
	{ t }: { t: Translate },
	{ ageFrom, ageTo }: { ageFrom: number | null; ageTo: number | null }
): string | null {
	if (ageFrom !== null && ageTo !== null)
		return t('gifts.stock.ageRange', { from: ageFrom, to: ageTo });
	if (ageFrom !== null) return t('gifts.stock.ageFrom', { from: ageFrom });
	return ageTo !== null ? t('gifts.stock.ageTo', { to: ageTo }) : null;
}

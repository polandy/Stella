import { LOCALES, type Locale } from '../i18n/locales';

// Never empty (docs/dev/03 §contact): explicit name, else what the parts make, else an error; shared with the profile's live *Shown as*.

export interface NameParts {
	displayName?: string | null;
	firstName?: string | null;
	lastName?: string | null;
	nickname?: string | null;
}

const clean = (value?: string | null): string => (value ?? '').trim();

/** Chosen once when the name is written, as the stored name is data, not interface copy. */
const NICKNAME_QUOTES: Readonly<Record<Locale, readonly [open: string, close: string]>> = {
	en: ['“', '”'],
	de: ['„', '“']
};

const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** *Thomas „Tom“ Brunner*; a nickname equal to the first name is left out, without a first name it stands unquoted; null without parts. */
function nameFromParts(parts: NameParts, locale: Locale): string | null {
	const first = clean(parts.firstName);
	const last = clean(parts.lastName);
	let nickname = clean(parts.nickname);
	if (nickname && fold(nickname) === fold(first)) nickname = '';
	const [open, close] = NICKNAME_QUOTES[locale];
	const words = first
		? [first, nickname ? `${open}${nickname}${close}` : '', last]
		: [nickname, last];
	return words.filter(Boolean).join(' ') || null;
}

/** What the parts made before the nickname joined the name: first and last, else the nickname. */
function nameFromPartsBefore(parts: NameParts): string | null {
	const fullName = [clean(parts.firstName), clean(parts.lastName)].filter(Boolean).join(' ');
	return fullName || clean(parts.nickname) || null;
}

/** Made by today's rule in either language or by the pre-nickname rule, so older rows still count as following their parts. */
function followsParts(name: NameParts): boolean {
	const shown = clean(name.displayName);
	const made = [nameFromPartsBefore(name), ...LOCALES.map((locale) => nameFromParts(name, locale))];
	return made.some((candidate) => candidate !== null && candidate === shown);
}

export function deriveDisplayName(parts: NameParts, locale: Locale): string {
	const explicit = clean(parts.displayName);
	if (explicit) return explicit;

	const fromParts = nameFromParts(parts, locale);
	if (fromParts) return fromParts;

	throw new Error('A contact needs at least a name or nickname.');
}

/** The one-off migration rule: the new name for a row the old rule made whose nickname now shows, else null; its test holds the migration to it. */
export function nameWithNickname(row: StoredName, locale: Locale): string | null {
	if (!clean(row.nickname) || clean(row.displayName) !== nameFromPartsBefore(row)) return null;
	const next = nameFromParts(row, locale);
	return next !== null && next !== clean(row.displayName) ? next : null;
}

/** A person's name as stored: the parts, and the shown name that is never empty. */
export interface StoredName {
	displayName: string;
	firstName: string | null;
	lastName: string | null;
	nickname: string | null;
}

/** The parts being changed; a part left out stays as it is, a blank one is taken off. */
export type NamePartsChange = Partial<Pick<StoredName, 'firstName' | 'lastName' | 'nickname'>>;

const orNull = (value: string | null): string | null => clean(value) || null;

/** The one rule every part change goes through (ADR-106): a made name is remade, a chosen one kept; a lone last name promotes a single-word name to first name, never a multi-word one; never empty. */
export function withNameParts(
	current: StoredName,
	change: NamePartsChange,
	locale: Locale
): StoredName {
	const pick = (key: keyof NamePartsChange) =>
		change[key] === undefined ? orNull(current[key]) : orNull(change[key] ?? null);
	let firstName = pick('firstName');
	const lastName = pick('lastName');
	const nickname = pick('nickname');

	let before: NameParts = current;
	const shownWords = clean(current.displayName).split(/\s+/).filter(Boolean);
	if (!clean(current.firstName) && !firstName && lastName && shownWords.length === 1) {
		firstName = shownWords[0]!;
		before = { ...current, firstName };
	}

	const displayName =
		(followsParts({ ...before, displayName: current.displayName }) &&
			nameFromParts({ firstName, lastName, nickname }, locale)) ||
		current.displayName;
	return { displayName, firstName, lastName, nickname };
}

/** Whether a member chose the shown name, so changed parts will not reach it and the editor says so. */
export function shownNameIsChosen(name: StoredName): boolean {
	return nameFromPartsBefore(name) !== null && !followsParts(name);
}

/** The profile editor's whole name: an unchanged following name is remade, a typed one stored, a blank one follows the parts; null when nothing names the person, which the caller refuses. */
export function withNameEdit(
	current: StoredName,
	change: NamePartsChange,
	shownName: string,
	locale: Locale
): StoredName | null {
	const next = withNameParts(current, change, locale);
	const typed = clean(shownName);
	if (typed === '') {
		const fromParts = nameFromParts(next, locale);
		return fromParts === null ? null : { ...next, displayName: fromParts };
	}
	if (typed === clean(current.displayName) && !shownNameIsChosen(current)) return next;
	return { ...next, displayName: typed };
}

import type { PartialDate } from '../../../dates/partial-date';
import type { CardField, CardLabel, KnownLabel } from '../../../import-match/card';
import { addressLine, labelOf } from '../import/contact-cards';
import {
	fingerprint,
	parseLine,
	splitEscaped,
	unescape,
	unfold,
	type Property
} from '../import/vcard-lines';
import { photoPrint } from './sync-plan';

// Only the kept-in-step facts are Stella's to write, so the card is rebuilt from the book's last text: every other line stays, and a line already saying what Stella holds keeps its label and what a phone tied to it (docs/dev/02 §2.16.3).

/** A picture as a card carries it. */
export interface CardPicture {
	mime: string;
	base64: string;
}

/** A linked person, as far as their card holds them. Addresses include their homes' lines. */
export interface PersonOnCard {
	firstName: string | null;
	lastName: string | null;
	displayName: string;
	birthday: PartialDate | null;
	phones: CardField[];
	emails: CardField[];
	addresses: CardField[];
	/** The avatar's photo id: a new avatar is a new id, so the hash moves without the file being read; null while Stella has none, which leaves the card's picture as it is. */
	photoId: string | null;
}

/** What the card holds of the person, changed by any kept-in-step fact and nothing else: a hash other than the stored one is a change to write out. */
export function stellaHash(person: PersonOnCard): string {
	return fingerprint(
		JSON.stringify([
			person.firstName,
			person.lastName,
			person.birthday,
			person.phones,
			person.emails,
			person.addresses,
			person.photoId
		])
	);
}

const TYPE_OF: Record<KnownLabel, string> = { home: 'HOME', work: 'WORK', mobile: 'CELL' };

/** The properties Stella writes; any other line of the card is left alone. */
const WRITTEN = ['N', 'FN', 'TEL', 'EMAIL', 'ADR'];

/** A save stamp the rebuilt card would carry wrongly; the book's etag says when it changed. */
const DROPPED = ['REV'];

/** The line saying the card's picture with this print is Stella's to replace. */
export const PICTURE_MARK = 'X-STELLA-PHOTO';

export const pictureMark = (picture: string) => `${PICTURE_MARK}:${photoPrint(picture)}`;

/** Most octets on one line before it folds (RFC 6350 §3.2). */
const FOLD_AT = 75;

/** Escape a text value (RFC 6350 §3.4). */
const escapeText = (value: string) =>
	value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

interface Line {
	text: string;
	property: Property;
}

const sameLabel = (a: CardLabel | null, b: CardLabel | null) =>
	JSON.stringify(a) === JSON.stringify(b);

/** Fold a line at 75 octets without splitting a character's bytes. */
function fold(line: string): string {
	const encoder = new TextEncoder();
	const out: string[] = [];
	let current = '';
	let size = 0;
	for (const char of line) {
		const bytes = encoder.encode(char).length;
		const limit = out.length === 0 ? FOLD_AT : FOLD_AT - 1;
		if (size + bytes > limit) {
			out.push(current);
			current = '';
			size = 0;
		}
		current += char;
		size += bytes;
	}
	out.push(current);
	return out.join('\r\n ');
}

/** A birthday as the card's version writes it; null when Stella's is not a day. */
function birthdayValue(birthday: PartialDate | null, v4: boolean): string | null {
	if (birthday?.precision === 'full') {
		return v4 ? birthday.value.replace(/-/g, '') : birthday.value;
	}
	if (birthday?.precision === 'month_day') {
		return v4 ? `--${birthday.value.slice(2).replace('-', '')}` : birthday.value;
	}
	return null;
}

function photoLine({ mime, base64 }: CardPicture, v4: boolean): string {
	if (v4) return `PHOTO:data:${mime};base64,${base64}`;
	const type = (mime.split('/')[1] ?? 'jpeg').toUpperCase();
	return `PHOTO;ENCODING=b;TYPE=${type}:${base64}`;
}

/** Rebuilds `base` (the card as the book last gave it) to hold `person`, with `photo` as its picture, or the card's own left in place when null. */
export function writeCard(base: string, person: PersonOnCard, photo: CardPicture | null): string {
	const lines: Line[] = unfold(base).flatMap((text) => {
		const property = parseLine(text);
		return property && property.name !== 'BEGIN' && property.name !== 'END'
			? [{ text, property }]
			: [];
	});
	const props = lines.map((l) => l.property);
	const version = props.find((p) => p.name === 'VERSION')?.raw.trim() ?? '3.0';
	const v4 = version.startsWith('4');
	const bday = birthdayValue(person.birthday, v4);

	const written = new Set(WRITTEN);
	if (bday !== null) written.add('BDAY');
	if (photo) written.add('PHOTO').add(PICTURE_MARK);

	// An address Stella cannot read is not one it holds, so it stays.
	const unread = (p: Property) => p.name === 'ADR' && addressLine(p) === null;
	// Before the PO box was read, Stella stored the line without it.
	const withoutPoBox = (p: Property) =>
		addressLine({ ...p, raw: ';' + splitEscaped(p.raw, ';').slice(1).join(';') });
	const ownLine = (l: Line) =>
		(!written.has(l.property.name) || unread(l.property)) && !DROPPED.includes(l.property.name);
	// A phone ties a label (and Apple an address's country) to its value by a group; those lines go or stay with the value.
	const writtenGroups = new Set(
		props.filter((p) => written.has(p.name) && !unread(p) && p.group !== null).map((p) => p.group!)
	);
	const kept = lines.filter(
		(l) => ownLine(l) && (l.property.group === null || !writtenGroups.has(l.property.group))
	);
	const usedGroups = new Set(lines.flatMap((l) => (l.property.group ? [l.property.group] : [])));
	let nextItem = 1;
	const freshGroup = () => {
		while (usedGroups.has(`item${nextItem}`)) nextItem++;
		usedGroups.add(`item${nextItem}`);
		return `item${nextItem}`;
	};

	/** Each value: the card's own line(s) when one says the same, else a new line. */
	function fieldLines(
		name: string,
		fields: CardField[],
		valuesOf: (p: Property) => (string | null)[],
		write: (value: string) => string,
		keepLeft: (p: Property) => boolean = () => false,
		keepsRaw: (p: Property, value: string) => boolean = () => false
	): string[] {
		const free = lines.filter((l) => l.property.name === name);
		const withTied = (line: Line) => {
			const group = line.property.group;
			const tied = group
				? lines.filter((l) => l.property.group === group && l !== line && ownLine(l))
				: [];
			return [line.text, ...tied.map((l) => l.text)];
		};
		// Every line of the same value and label is taken first, so no relabelled field takes it.
		const same = fields.map((field) => {
			const at = free.findIndex(
				(l) =>
					valuesOf(l.property).includes(field.value) &&
					sameLabel(labelOf(l.property, props), field.label)
			);
			return at === -1 ? undefined : free.splice(at, 1)[0];
		});
		const matched = fields.flatMap((field, i) => {
			const line = same[i];
			if (line) return withTied(line);
			const at = free.findIndex((l) => keepsRaw(l.property, field.value));
			const value = at === -1 ? write(field.value) : free.splice(at, 1)[0]!.property.raw;
			const label = field.label;
			if (label && 'typed' in label) {
				const group = freshGroup();
				return [`${group}.${name}:${value}`, `${group}.X-ABLABEL:${escapeText(label.typed)}`];
			}
			const type = label ? `;TYPE=${TYPE_OF[label.known]}` : '';
			return [`${name}${type}:${value}`];
		});
		return [...matched, ...free.filter((l) => keepLeft(l.property)).flatMap(withTied)];
	}

	const n = props.find((p) => p.name === 'N');
	const nameParts = n ? splitEscaped(n.raw, ';') : [];
	while (nameParts.length < 5) nameParts.push('');
	nameParts[0] = escapeText(person.lastName ?? '');
	nameParts[1] = escapeText(person.firstName ?? '');
	const formatted =
		[person.firstName, person.lastName].filter(Boolean).join(' ') || person.displayName;

	const text = (p: Property) => [unescape(p.raw).trim() || null];
	const out = [
		'BEGIN:VCARD',
		...kept.filter((l) => l.property.name === 'VERSION').map((l) => l.text),
		...(kept.some((l) => l.property.name === 'VERSION') ? [] : ['VERSION:3.0']),
		...kept.filter((l) => l.property.name !== 'VERSION').map((l) => l.text),
		`FN:${escapeText(formatted)}`,
		`N:${nameParts.join(';')}`,
		...fieldLines('TEL', person.phones, text, escapeText),
		...fieldLines('EMAIL', person.emails, text, escapeText),
		// A home is one line in Stella; it goes out as the street, which reads back as that line.
		// A PO box alone that no address of the person has, whatever its label, may never have been read, so it stays.
		...fieldLines(
			'ADR',
			person.addresses,
			(p) => [addressLine(p), withoutPoBox(p)],
			(v) => `;;${escapeText(v)};;;;`,
			(p) =>
				!unread(p) &&
				withoutPoBox(p) === null &&
				!person.addresses.some((a) => a.value === addressLine(p)),
			// A relabelled line held without its PO box keeps the card's parts, unless an address holds it whole.
			(p, value) =>
				withoutPoBox(p) === value && !person.addresses.some((a) => a.value === addressLine(p))
		),
		...(bday === null ? [] : [`BDAY:${bday}`]),
		...(photo ? [photoLine(photo, v4), pictureMark(photo.base64)] : []),
		'END:VCARD'
	];
	return out.map(fold).join('\r\n') + '\r\n';
}

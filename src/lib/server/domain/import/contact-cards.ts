import { partialDateOfDay, type PartialDate } from '../../../dates/partial-date';
import {
	fullName,
	type CardField,
	type CardLabel,
	type IncomingCard,
	type KnownLabel
} from '../../../import-match/card';
import { distinctFields, type FieldFactKind } from '../../../import-match/merge-plan';
import { foldName, normaliseEmail, normalisePhone } from '../../../import-match/normalise';
import {
	cardFingerprint,
	orNull,
	parseDay,
	readAddress,
	readName,
	readPhoto,
	splitCards,
	splitEscaped,
	unescape,
	type Property
} from './vcard-lines';
import { detectSource, ownCategories, type VCardSource } from './vcard-source';

// Each card as the facts the review compares, under a key stable across exports; new people still go through `readVCard`.

export interface ContactCards {
	source: VCardSource;
	cards: IncomingCard[];
	/** Cards whose picture is only a link (Google's), which the report counts. */
	linkPhotos: number;
}

/** The vCard types that name one of Stella's own labels; the rest (`INTERNET`, `VOICE`, …) say nothing. */
const KNOWN_TYPES: Record<string, KnownLabel> = { HOME: 'home', WORK: 'work', CELL: 'mobile' };

/** Google's photo URL carries the contact's id, the one thing about a Google card that lasts. */
const GOOGLE_CONTACT_ID = /googleusercontent\.com\/contacts\/([^/?#=]+)/i;

/** Properties that change on every save; a card differing only in these is not changed. */
const STAMPS = ['REV', 'PRODID'];

/** A custom label (`itemN.X-ABLabel`) wins; else the first type Stella has a label for. */
export function labelOf(property: Property, card: Property[]): CardLabel | null {
	if (property.group !== null) {
		const typed = card.find((p) => p.group === property.group && p.name === 'X-ABLABEL');
		const text = orNull(unescape(typed?.raw ?? ''));
		if (text) return { typed: text };
	}
	// vCard 2.1 writes a type as a bare parameter (`TEL;CELL:`), so its name counts too.
	const types = [...(property.params.get('TYPE') ?? []), ...property.params.keys()];
	for (const type of types) {
		const known = KNOWN_TYPES[type.toUpperCase()];
		if (known) return { known };
	}
	return null;
}

/** A card's fields of one property, each with its label and each value once. */
export function fieldsOf(
	card: Property[],
	name: string,
	kind: FieldFactKind,
	value: (p: Property) => string | null
): CardField[] {
	const fields = card
		.filter((p) => p.name === name)
		.flatMap((p) => {
			const text = value(p);
			return text === null ? [] : [{ value: text, label: labelOf(p, card) }];
		});
	return distinctFields(kind, fields);
}

/** The line Stella stores an address as: the mapping's join (`plan.ts`) with the PO box after the street. */
export function addressLine(property: Property): string | null {
	const a = readAddress(property);
	const poBox = orNull(unescape(splitEscaped(property.raw, ';')[0] ?? ''));
	const cityLine = orNull([a.postalCode, a.city].filter(Boolean).join(' '));
	return orNull([a.street, poBox, cityLine, a.province, a.country].filter(Boolean).join(', '));
}

function birthdayOf(property: Property | undefined): PartialDate | null {
	const day = property ? parseDay(unescape(property.raw)) : null;
	if (!day) return null;
	// vCard 3.0 cannot leave out a year, so Apple and DAVx5 write a stand-in one and name it.
	const omitted = property?.params.get('X-APPLE-OMIT-YEAR')?.[0];
	if (omitted !== undefined && day.date.startsWith(`${omitted}-`)) {
		return partialDateOfDay(`--${day.date.slice(5)}`);
	}
	return partialDateOfDay(day.isYearUnknown ? `--${day.date.slice(5)}` : day.date);
}

/** UID, else Google's id from the photo, else folded name and first email or number: a renamed picture-less Google contact is new next time but matches strongly. */
function keyOf(card: Property[], incoming: Omit<IncomingCard, 'key' | 'hash'>): string {
	const uid = orNull(card.find((p) => p.name === 'UID')?.raw)?.replace(/^urn:uuid:/i, '');
	if (uid) return uid;
	for (const photo of card.filter((p) => p.name === 'PHOTO')) {
		const id = GOOGLE_CONTACT_ID.exec(photo.raw)?.[1];
		if (id) return `photo:${id}`;
	}
	const email = incoming.emails[0]?.value;
	const phone = incoming.phones[0] && normalisePhone(incoming.phones[0].value);
	const reach = email
		? normaliseEmail(email)
		: (phone?.international ?? incoming.phones[0]?.value.replace(/\D/g, '') ?? '');
	return `name:${foldName(fullName(incoming))}|${reach}`;
}

function readCard(card: Property[], index: number, source: VCardSource) {
	const first = (name: string) => card.find((p) => p.name === name);
	const text = (p: Property) => orNull(unescape(p.raw));

	const { firstName, lastName, formatted } = readName(card, index);
	const photos = card.filter((p) => p.name === 'PHOTO');
	const org = first('ORG') ? splitEscaped(first('ORG')!.raw, ';').map(unescape) : [];
	const incoming: Omit<IncomingCard, 'key' | 'hash'> = {
		firstName,
		lastName,
		displayName: formatted ?? [firstName, lastName].filter(Boolean).join(' '),
		nickname: orNull(splitEscaped(first('NICKNAME')?.raw ?? '', ',').map(unescape)[0]),
		company: orNull(org[0]),
		jobTitle: orNull(unescape(first('TITLE')?.raw ?? '')),
		birthday: birthdayOf(first('BDAY')),
		emails: fieldsOf(card, 'EMAIL', 'email', text),
		phones: fieldsOf(card, 'TEL', 'phone', text),
		addresses: fieldsOf(card, 'ADR', 'address', addressLine),
		urls: fieldsOf(card, 'URL', 'url', text),
		tags: ownCategories(card, source),
		photo: photos.some((p) => readPhoto(p, 'photo', 'card') !== null)
			? 'inline'
			: photos.length > 0
				? 'link'
				: null
	};
	return {
		...incoming,
		key: keyOf(card, incoming),
		hash: cardFingerprint(card.filter((p) => !STAMPS.includes(p.name)))
	};
}

/** Read a vCard file into the cards the matching review compares. Pure. */
export function readContactCards(text: string): ContactCards {
	const properties = splitCards(text);
	const source = detectSource(properties);
	const seen = new Map<string, number>();
	const cards = properties.map((card, index) => {
		const read = readCard(card, index, source);
		// Two cards with one key would share one remembered answer; the second is told apart.
		const count = (seen.get(read.key) ?? 0) + 1;
		seen.set(read.key, count);
		return count === 1 ? read : { ...read, key: `${read.key}~${count}` };
	});
	return { source, cards, linkPhotos: cards.filter((c) => c.photo === 'link').length };
}

import type {
	MonicaAddress,
	MonicaContact,
	MonicaContactField,
	MonicaContactFieldType,
	SourceExport,
	MonicaGender,
	MonicaNote,
	MonicaPhoto,
	MonicaSpecialDate,
	MonicaTag
} from './monica/monica-export';
import {
	cardFingerprint,
	fingerprint,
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
import { foldAddress } from '../../../people/same-address';
import { addressLine, fieldsOf } from './contact-cards';
import { detectSource, ownCategories } from './vcard-source';

export { VCardError } from './vcard-lines';

// A vCard is contacts only, so it fills the same view sparsely and the mapping downstream is unchanged.

/** The field types a vCard can produce; Monica's own numeric ids have no meaning here. */
const FIELD_TYPES: MonicaContactFieldType[] = [
	{ id: 'email', name: 'Email', type: 'email', protocol: null },
	{ id: 'phone', name: 'Phone', type: 'phone', protocol: null },
	{ id: 'url', name: 'Website', type: 'url', protocol: null }
];

/** vCard's three gender codes; the mapping turns them into Stella's free text. */
const GENDER_CODES = ['M', 'F', 'O'];

/** A source id ends up in `/contacts/<id>` and `/media/<id>`; a card whose UID is not URL-safe is keyed by its contents instead. */
const URL_SAFE_ID = /^[A-Za-z0-9._~:@+-]+$/;

/** Read a vCard file into the typed view the mapping works on. Pure; see the module comment. */
export function readVCard(text: string): SourceExport {
	const contacts: MonicaContact[] = [];
	const specialDates: MonicaSpecialDate[] = [];
	const contactFields: MonicaContactField[] = [];
	const addresses: MonicaAddress[] = [];
	const notes: MonicaNote[] = [];
	const photos: MonicaPhoto[] = [];
	const genderCodes = new Set<string>();
	const tagContacts = new Map<string, string[]>();

	const cards = splitCards(text);
	const source = detectSource(cards);
	const seenIds = new Map<string, number>();
	cards.forEach((card, index) => {
		const first = (name: string) => card.find((p) => p.name === name);
		const all = (name: string) => card.filter((p) => p.name === name);

		const uid = orNull(first('UID')?.raw)?.replace(/^urn:uuid:/i, '');
		// Without a usable UID the id must still be stable; a positional one would make two address books collide.
		const ownId =
			uid !== undefined && URL_SAFE_ID.test(uid) ? uid : `card-${cardFingerprint(card)}`;
		// A contact saved twice becomes two people, since the review asks about each card.
		const count = (seenIds.get(ownId) ?? 0) + 1;
		seenIds.set(ownId, count);
		const id = count === 1 ? ownId : `${ownId}~${count}`;

		const { firstName, middleName, lastName } = readName(card, index);

		const birthday = first('BDAY') ? parseDay(unescape(first('BDAY')!.raw)) : null;
		let birthdaySpecialDateId: string | null = null;
		if (birthday) {
			birthdaySpecialDateId = `${id}~bday`;
			specialDates.push({
				id: birthdaySpecialDateId,
				contactId: id,
				isAgeBased: false,
				isYearUnknown: birthday.isYearUnknown,
				date: birthday.date
			});
		}

		let fieldIndex = 0;
		const text = (p: Property) => orNull(unescape(p.raw));
		for (const [name, typeId] of [
			['EMAIL', 'email'],
			['TEL', 'phone'],
			['URL', 'url']
		] as const) {
			for (const { value, label } of fieldsOf(card, name, typeId, text)) {
				contactFields.push({
					id: `${id}~${fieldIndex++}`,
					contactId: id,
					typeId,
					data: value,
					createdAt: null,
					label
				});
			}
		}

		let addressIndex = 0;
		const seenAddresses = new Set<string>();
		for (const p of all('ADR')) {
			const line = foldAddress(addressLine(p) ?? '');
			if (seenAddresses.has(line)) continue;
			seenAddresses.add(line);
			addresses.push({
				id: `${id}~adr${addressIndex++}`,
				contactId: id,
				name: orNull(p.params.get('TYPE')?.[0]),
				...readAddress(p)
			});
		}

		let noteIndex = 0;
		for (const p of all('NOTE')) {
			const body = orNull(unescape(p.raw));
			if (body)
				notes.push({
					id: `${id}~note${noteIndex++}`,
					contactId: id,
					body,
					isFavorited: false,
					createdAt: null
				});
		}

		for (const name of ownCategories(card, source)) {
			const members = tagContacts.get(name) ?? [];
			if (!members.includes(id)) members.push(id);
			tagContacts.set(name, members);
		}

		let avatarPhotoId: string | null = null;
		let photoIndex = 0;
		for (const p of all('PHOTO')) {
			const photo = readPhoto(p, `${id}~photo${photoIndex++}`, id);
			if (!photo) continue;
			photos.push(photo);
			avatarPhotoId ??= String(photo.id);
		}

		const genderCode =
			orNull(splitEscaped(first('GENDER')?.raw ?? '', ';')[0])?.toUpperCase() ?? null;
		const gender = genderCode !== null && GENDER_CODES.includes(genderCode) ? genderCode : null;
		if (gender) genderCodes.add(gender);

		const org = first('ORG') ? splitEscaped(first('ORG')!.raw, ';').map(unescape) : [];
		contacts.push({
			id,
			firstName,
			middleName,
			lastName,
			nickname: orNull(splitEscaped(first('NICKNAME')?.raw ?? '', ',').map(unescape)[0]),
			genderId: gender,
			description: null,
			isPartial: false,
			isDead: false,
			deceasedSpecialDateId: null,
			birthdaySpecialDateId,
			firstMetSpecialDateId: null,
			firstMetThroughContactId: null,
			firstMetWhere: null,
			firstMetAdditionalInfo: null,
			job: orNull(unescape(first('TITLE')?.raw ?? '')),
			company: orNull(org[0]),
			avatarSource: avatarPhotoId === null ? null : 'photo',
			avatarPhotoId,
			deletedAt: null,
			createdAt: null
		});
	});

	// A tag's id is its name: a per-file number cannot hold across two address books.
	const tags: MonicaTag[] = [...tagContacts.entries()].map(([name, contactIds]) => ({
		id: `tag-${fingerprint(name)}`,
		name,
		contactIds
	}));
	const genders: MonicaGender[] = [...genderCodes].map((code) => ({
		id: code,
		type: code,
		name: code
	}));

	return {
		source: 'vcard',
		contacts,
		genders,
		specialDates,
		relationshipTypes: [],
		relationships: [],
		contactFieldTypes: FIELD_TYPES,
		contactFields,
		addresses,
		notes,
		activities: [],
		tags,
		photos,
		gifts: [],
		tasks: [],
		lifeEvents: [],
		pets: [],
		journalEntries: [],
		userCount: 1,
		derivedReminderCount: 0
	};
}

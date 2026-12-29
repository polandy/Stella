import { describe, expect, it } from 'bun:test';
import { COMMAND_TYPES, isPhotoCommandType, isQueueable } from '../../commands/commands';
import { SENT_IMMICH_LIMIT } from '../../immich/library-pick';
import { OUTBOX_FIXTURES } from '../../pwa/fixtures/outbox-fixtures';
import { migrateOutbox } from '../../pwa/outbox-schema';
import { parseCommand, parsePhotoCommand, readCommand } from './parse';

// A phone's outbox may send JSON from an older build or tampered with (docs/dev/04 §4.11.2): anything not exactly a known command is refused whole.

const ID = '01K6A5ZQ3V9W8X7Y6Z5A4B3C2D';
const good: {
	id: string;
	type: 'moment.capture';
	payload: { body: string; entryDate: string; visibility: 'private'; newPeople: string[] };
	issuedAt: number;
} = {
	id: ID,
	type: 'moment.capture',
	payload: {
		body: '  Coffee with @Julia  ',
		entryDate: '2026-09-27',
		visibility: 'private',
		newPeople: ['Vesna']
	},
	issuedAt: 1_700_000_000_000
};

describe('parseCommand', () => {
	it('reads a moment, trimming its text', () => {
		expect(parseCommand(good)).toEqual({
			...good,
			payload: { ...good.payload, body: 'Coffee with @Julia' }
		});
	});

	it('reads the person a moment was written on the page of', () => {
		const parsed = parseCommand({ ...good, payload: { ...good.payload, anchorId: 'markus' } });
		expect(parsed?.payload).toMatchObject({ anchorId: 'markus' });
	});

	it('refuses an empty anchor rather than reading it as none', () => {
		expect(parseCommand({ ...good, payload: { ...good.payload, anchorId: '' } })).toBeNull();
	});

	it('reads the further people a moment is about (docs/dev/02 §2.20.3)', () => {
		const parsed = parseCommand({
			...good,
			payload: { ...good.payload, subjectIds: ['sandra', 'lea'] }
		});
		expect(parsed?.payload).toMatchObject({ subjectIds: ['sandra', 'lea'] });
		expect(
			parseCommand({ ...good, payload: { ...good.payload, subjectIds: ['sandra', ''] } })
		).toBeNull();
	});

	it('reads which earlier version a moment, a note or a call replaces (ADR-155)', () => {
		const about = { contactId: 'julia' };
		const kinds = [
			good,
			{ ...good, type: 'note.add', payload: { ...about, body: 'Plays the cello' } },
			{
				...good,
				type: 'interaction.log',
				payload: { ...about, kind: 'call', happenedAt: '2026-09-27' }
			}
		];
		for (const one of kinds) {
			const naming = (replaces: string) =>
				parseCommand({ ...one, payload: { ...one.payload, replaces } });
			expect(naming(ID)?.payload).toMatchObject({ replaces: ID });
			expect(naming('not-a-command-id')).toBeNull();
		}
	});

	it('reads the Immich photos a moment refers to (ADR-132)', () => {
		const parsed = parseCommand({ ...good, payload: { ...good.payload, immichTokens: ['a.b'] } });
		expect(parsed?.payload).toMatchObject({ immichTokens: ['a.b'] });
	});

	it('defaults a moment to shared and to nobody new, as the form does', () => {
		const parsed = parseCommand({
			...good,
			payload: { body: 'x @Julia', entryDate: '2026-09-27' }
		});
		expect(parsed?.payload).toEqual({
			body: 'x @Julia',
			entryDate: '2026-09-27',
			visibility: 'shared',
			newPeople: []
		});
	});

	it('reads a person created with a moment, name and description with it', () => {
		const parsed = parseCommand({
			...good,
			payload: {
				...good.payload,
				newPeople: [
					'Vesna',
					{ key: 'k1', firstName: ' Thomas ', lastName: '', description: ' Hut guide ' }
				]
			}
		});
		expect(parsed?.payload).toMatchObject({
			newPeople: [
				'Vesna',
				{ key: 'k1', firstName: 'Thomas', lastName: null, description: 'Hut guide' }
			]
		});
		const nameless = { key: 'k1', firstName: '  ', lastName: null, description: null };
		expect(
			parseCommand({ ...good, payload: { ...good.payload, newPeople: [nameless] } })
		).toBeNull();
	});

	it('refuses what is not exactly a known command', () => {
		expect(parseCommand(null)).toBeNull();
		expect(parseCommand({ ...good, type: 'contact.delete' })).toBeNull();
		expect(parseCommand({ ...good, id: 'not-an-id' })).toBeNull();
		expect(parseCommand({ ...good, issuedAt: 'yesterday' })).toBeNull();
		expect(parseCommand({ ...good, payload: { ...good.payload, body: '   ' } })).toBeNull();
		expect(
			parseCommand({ ...good, payload: { ...good.payload, entryDate: '27.09.2026' } })
		).toBeNull();
		expect(
			parseCommand({ ...good, payload: { ...good.payload, visibility: 'public' } })
		).toBeNull();
	});
});

describe('parseCommand, for a note', () => {
	const note = {
		id: ID,
		type: 'note.add',
		payload: {
			contactId: 'julia',
			body: ' moving to @Bern ',
			visibility: 'private',
			isPinned: true
		},
		issuedAt: 3
	};

	it('reads a note on a person, trimming its text', () => {
		expect(parseCommand(note)?.payload).toEqual({
			contactId: 'julia',
			body: 'moving to @Bern',
			visibility: 'private',
			isPinned: true
		});
	});

	it('refuses a note on nobody, or an empty one', () => {
		expect(parseCommand({ ...note, payload: { ...note.payload, contactId: '' } })).toBeNull();
		expect(parseCommand({ ...note, payload: { ...note.payload, body: ' ' } })).toBeNull();
	});
});

describe('parseCommand, for a call or visit', () => {
	const call = {
		id: ID,
		type: 'interaction.log',
		payload: { contactId: 'oma', kind: 'call', happenedAt: '2026-09-27' },
		issuedAt: 3
	};

	it('reads a call, filling in what the form may leave out', () => {
		expect(parseCommand(call)?.payload).toEqual({
			contactId: 'oma',
			kind: 'call',
			happenedAt: '2026-09-27',
			title: null,
			description: null,
			visibility: 'shared',
			participantIds: []
		});
	});

	it('refuses an unknown kind or a day that is not one', () => {
		expect(parseCommand({ ...call, payload: { ...call.payload, kind: 'telegram' } })).toBeNull();
		expect(
			parseCommand({ ...call, payload: { ...call.payload, happenedAt: 'Sunday' } })
		).toBeNull();
	});
});

describe('parseCommand, for a tag or a circle', () => {
	it('reads a tag by name, with or without a colour, and refuses a colour it does not know', () => {
		const tag = {
			id: ID,
			type: 'tag.assign',
			payload: { contactId: 'julia', name: ' choir ' },
			issuedAt: 3
		};
		expect(parseCommand(tag)?.payload).toEqual({ contactId: 'julia', name: 'choir', color: null });
		expect(parseCommand({ ...tag, payload: { ...tag.payload, color: 'plaid' } })).toBeNull();
	});

	it('reads a circle by name, an empty role meaning none', () => {
		const join = {
			id: ID,
			type: 'circle.join',
			payload: { contactId: 'julia', circleName: 'Choir', role: ' ' },
			issuedAt: 3
		};
		expect(parseCommand(join)?.payload).toEqual({
			contactId: 'julia',
			circleName: 'Choir',
			role: null
		});
		expect(parseCommand({ ...join, payload: { ...join.payload, circleName: '' } })).toBeNull();
	});
});

describe('parseCommand, for a relationship', () => {
	it('reads a link, empty specifics meaning none', () => {
		const link = {
			id: ID,
			type: 'relationship.add',
			payload: {
				contactId: 'anna',
				targetId: 'bert',
				typeChoice: 'reverse:parent_child',
				description: ' ',
				sinceDate: ''
			},
			issuedAt: 3
		};
		expect(parseCommand(link)?.payload).toEqual({
			contactId: 'anna',
			targetId: 'bert',
			typeChoice: 'reverse:parent_child',
			description: null,
			sinceDate: null,
			untilDate: null,
			parentKind: null,
			status: null
		});
		expect(parseCommand({ ...link, payload: { ...link.payload, targetId: '' } })).toBeNull();
	});
});

describe('parseCommand, for several links at once', () => {
	const batch = {
		id: ID,
		type: 'relationship.addMany',
		payload: {
			contactId: 'lio',
			typeChoice: 'reverse:parent_child',
			status: 'current',
			description: ' ',
			links: [
				{ targetId: 'anna', sinceDate: '2015-04-12' },
				{ targetId: 'bert', sinceDate: '' }
			]
		},
		issuedAt: 3
	};

	it('reads the shared fields once and a since day per link, empty meaning none', () => {
		expect(parseCommand(batch)?.payload).toEqual({
			contactId: 'lio',
			typeChoice: 'reverse:parent_child',
			status: 'current',
			description: null,
			untilDate: null,
			parentKind: null,
			links: [
				{ targetId: 'anna', sinceDate: '2015-04-12' },
				{ targetId: 'bert', sinceDate: null }
			]
		});
	});

	it('reads a missing status as current, the state every new link starts in', () => {
		const { status: _status, ...rest } = batch.payload;
		expect(parseCommand({ ...batch, payload: rest })?.payload).toMatchObject({ status: 'current' });
		expect(parseCommand({ ...batch, payload: { ...rest, status: null } })?.payload).toMatchObject({
			status: 'current'
		});
	});

	it('refuses a batch with nobody in it, a link without a person, or a status Stella does not know', () => {
		expect(parseCommand({ ...batch, payload: { ...batch.payload, links: [] } })).toBeNull();
		expect(
			parseCommand({
				...batch,
				payload: { ...batch.payload, links: [{ targetId: '', sinceDate: null }] }
			})
		).toBeNull();
		expect(parseCommand({ ...batch, payload: { ...batch.payload, status: 'ex' } })).toBeNull();
	});
});

describe('parseCommand, for a new person', () => {
	const person = {
		id: ID,
		type: 'contact.add',
		payload: { firstName: ' Vesna ', lastName: '', birthDate: '1990-04-02' },
		issuedAt: 3
	};

	it('reads a new person, empty fields meaning none', () => {
		expect(parseCommand(person)?.payload).toEqual({
			firstName: 'Vesna',
			lastName: null,
			nickname: null,
			description: null,
			howWeMet: null,
			metPlace: null,
			birthDate: '1990-04-02',
			birthYearEstimate: null,
			gender: null,
			visibility: 'shared',
			isSelf: false
		});
	});

	it('reads that the member is adding themselves, and nothing but a yes as yes', () => {
		const asked = (isSelf: unknown) =>
			parseCommand({ ...person, payload: { ...person.payload, isSelf } });

		expect(asked(true)?.payload).toMatchObject({ isSelf: true });
		expect(asked(false)?.payload).toMatchObject({ isSelf: false });
		expect(asked('1')).toBeNull();
	});

	it('reads the gender chosen for them, one of the three', () => {
		expect(
			parseCommand({ ...person, payload: { ...person.payload, gender: 'diverse' } })?.payload
		).toMatchObject({
			gender: 'diverse'
		});
	});

	it('refuses a gender that is not one of the three, rather than dropping it', () => {
		expect(parseCommand({ ...person, payload: { ...person.payload, gender: 'other' } })).toBeNull();
	});

	it('refuses a person with no name at all', () => {
		expect(parseCommand({ ...person, payload: { firstName: ' ', nickname: '' } })).toBeNull();
	});
});

describe('parseCommand, for a journal-page entry', () => {
	const entry = {
		id: ID,
		type: 'journal.write',
		payload: { contactId: 'julia', entryDate: '2026-09-27', title: ' Lake ', body: ' Swam ' },
		issuedAt: 3
	};

	it('reads an entry, trimming it, an empty title meaning none and shared by default', () => {
		expect(parseCommand(entry)?.payload).toEqual({
			contactId: 'julia',
			entryDate: '2026-09-27',
			title: 'Lake',
			body: 'Swam',
			visibility: 'shared'
		});
		expect(
			parseCommand({ ...entry, payload: { ...entry.payload, title: '  ' } })?.payload
		).toMatchObject({ title: null });
	});

	it('reads the Immich photos it refers to, and refuses an empty token or too many (ADR-132)', () => {
		const tokens = (immichTokens: string[]) =>
			parseCommand({ ...entry, payload: { ...entry.payload, immichTokens } });
		expect(tokens(['a.b'])?.payload).toMatchObject({ immichTokens: ['a.b'] });
		expect(tokens([''])).toBeNull();
		expect(tokens(Array.from({ length: SENT_IMMICH_LIMIT + 1 }, () => 'a.b'))).toBeNull();
	});

	it('refuses an empty entry, or one on no day', () => {
		expect(parseCommand({ ...entry, payload: { ...entry.payload, body: ' ' } })).toBeNull();
		expect(
			parseCommand({ ...entry, payload: { ...entry.payload, entryDate: 'today' } })
		).toBeNull();
	});
});

describe('parseCommand, for a field or a date', () => {
	const field = {
		id: ID,
		type: 'field.add',
		payload: { contactId: 'julia', kind: 'phone', label: '', value: ' 079 123 ' },
		issuedAt: 3
	};
	const date = {
		id: ID,
		type: 'date.add',
		payload: { contactId: 'julia', kind: 'anniversary', date: '--06-12' },
		issuedAt: 3
	};

	it('reads a field, trimming its value, an empty label meaning none', () => {
		expect(parseCommand(field)?.payload).toEqual({
			contactId: 'julia',
			kind: 'phone',
			label: null,
			value: '079 123'
		});
	});

	it('refuses a field of an unknown kind, or with no value', () => {
		expect(parseCommand({ ...field, payload: { ...field.payload, kind: 'fax' } })).toBeNull();
		expect(parseCommand({ ...field, payload: { ...field.payload, value: ' ' } })).toBeNull();
	});

	it('reads a date, yearly and remembered unless the form says otherwise', () => {
		expect(parseCommand(date)?.payload).toEqual({
			contactId: 'julia',
			kind: 'anniversary',
			label: null,
			date: '--06-12',
			recursYearly: true,
			remind: true
		});
		expect(
			parseCommand({ ...date, payload: { ...date.payload, recursYearly: false, remind: false } })
				?.payload
		).toMatchObject({
			recursYearly: false,
			remind: false
		});
	});

	it('refuses a date of an unknown kind, or with no day', () => {
		expect(parseCommand({ ...date, payload: { ...date.payload, kind: 'nameday' } })).toBeNull();
		expect(parseCommand({ ...date, payload: { ...date.payload, date: '' } })).toBeNull();
	});
});

describe('parseCommand, for a gallery upload', () => {
	const gallery = { id: ID, type: 'gallery.add', payload: { contactId: 'julia' }, issuedAt: 3 };

	it('reads the person the photos go to, shared by default', () => {
		expect(parseCommand(gallery)?.payload).toEqual({ contactId: 'julia', visibility: 'shared' });
	});

	it('refuses an upload for nobody', () => {
		expect(parseCommand({ ...gallery, payload: { contactId: '' } })).toBeNull();
	});
});

describe('parseCommand, for a circle photo upload', () => {
	const upload = {
		id: ID,
		type: 'circleGallery.add',
		payload: { circleId: 'class-1b', role: 'Student' },
		issuedAt: 3
	};

	it('reads the circle and the role the photos go to, shared by default', () => {
		expect(parseCommand(upload)?.payload).toEqual({
			circleId: 'class-1b',
			role: 'Student',
			visibility: 'shared'
		});
	});

	it('reads a blank or missing role as no role', () => {
		expect(
			parseCommand({ ...upload, payload: { circleId: 'k', role: '  ' } })?.payload
		).toMatchObject({ role: null });
		expect(parseCommand({ ...upload, payload: { circleId: 'k' } })?.payload).toMatchObject({
			role: null
		});
	});

	it('refuses an upload for no circle', () => {
		expect(parseCommand({ ...upload, payload: { circleId: '' } })).toBeNull();
	});
});

describe('the stock picture commands', () => {
	for (const type of ['stock.pictureFor', 'stock.photoRemove'] as const) {
		const command = { id: ID, type, payload: { stockItemId: 's1' }, issuedAt: 3 };

		it(`reads ${type} for an item, and refuses it for none`, () => {
			expect(parseCommand(command)).toEqual(command);
			expect(parseCommand({ ...command, payload: { stockItemId: '' } })).toBeNull();
			expect(parseCommand({ ...command, payload: {} })).toBeNull();
		});
	}
});

describe('parsePhotoCommand', () => {
	const bytes = new Uint8Array([1, 2, 3]);
	const photo = {
		id: ID,
		type: 'moment.photo',
		parentId: '01K6A5ZQ3V9W8X7Y6Z5A4B3C2E',
		image: bytes,
		thumb: bytes,
		width: 1600,
		height: 1200,
		issuedAt: 5
	};

	it('reads a photo for the entry sent before it', () => {
		expect(parsePhotoCommand(photo)).toEqual({
			id: ID,
			type: 'moment.photo',
			payload: { parentId: photo.parentId, image: bytes, thumb: bytes, width: 1600, height: 1200 },
			issuedAt: 5
		});
	});

	it('reads a photo for a gallery upload sent before it', () => {
		expect(parsePhotoCommand({ ...photo, type: 'gallery.photo' })?.type).toBe('gallery.photo');
	});

	it('reads a photo for a circle photo upload sent before it', () => {
		expect(parsePhotoCommand({ ...photo, type: 'circleGallery.photo' })?.type).toBe(
			'circleGallery.photo'
		);
	});

	it('reads a picture for a stock item', () => {
		expect(parsePhotoCommand({ ...photo, type: 'stock.photo' })?.type).toBe('stock.photo');
	});

	it('reads the 1600 px view a large circle photo is sent with', () => {
		const view = new Uint8Array([4, 5]);
		const parsed = parsePhotoCommand({ ...photo, type: 'circleGallery.photo', width: 4096, view });
		expect(parsed?.payload).toEqual({
			parentId: photo.parentId,
			image: bytes,
			thumb: bytes,
			view,
			width: 4096,
			height: 1200
		});
		// No view is no view, not an empty one.
		expect(
			parsePhotoCommand({ ...photo, type: 'circleGallery.photo', view: null })?.payload
		).not.toHaveProperty('view');
		expect(parsePhotoCommand({ ...photo, type: 'circleGallery.photo', view: 'bytes' })).toBeNull();
	});

	it('reads the capture date a photo carries, and none is none', () => {
		const parsed = parsePhotoCommand({
			...photo,
			type: 'gallery.photo',
			takenAt: '2019-05-03T00:30:15+02:00'
		});
		expect(parsed?.payload).toEqual({
			parentId: photo.parentId,
			image: bytes,
			thumb: bytes,
			width: 1600,
			height: 1200,
			takenAt: '2019-05-03T00:30:15+02:00'
		});
		expect(parsePhotoCommand({ ...photo, takenAt: null })?.payload).not.toHaveProperty('takenAt');
	});

	it('refuses a capture date that is not one', () => {
		for (const takenAt of [
			'',
			'2019:05:03 00:30:15',
			'2019-02-30T10:00:00',
			'yesterday',
			1_556_843_415_000
		]) {
			expect(parsePhotoCommand({ ...photo, takenAt })).toBeNull();
		}
	});

	it('refuses a photo of no known type, with no parent, no bytes or no size', () => {
		expect(parsePhotoCommand({ ...photo, type: 'note.add' })).toBeNull();
		expect(parsePhotoCommand({ ...photo, type: null })).toBeNull();
		expect(parsePhotoCommand({ ...photo, parentId: 'x' })).toBeNull();
		expect(parsePhotoCommand({ ...photo, image: 'bytes' })).toBeNull();
		expect(parsePhotoCommand({ ...photo, width: Number.NaN })).toBeNull();
		expect(parsePhotoCommand({ ...photo, id: '' })).toBeNull();
	});
});

describe('readCommand', () => {
	// What a form action needs to answer in the member's words: which part did not read.
	it('reads a command of the type it was told, the same as parseCommand', () => {
		const reading: unknown = readCommand(good);
		expect(reading).toEqual({ ok: true, command: parseCommand(good) });
	});

	it('names the first payload field that does not read', () => {
		expect(readCommand({ ...good, payload: { ...good.payload, body: ' ' } })).toEqual({
			ok: false,
			part: 'payload',
			field: 'body'
		});
		expect(readCommand({ ...good, payload: { ...good.payload, entryDate: '27.09.2026' } })).toEqual(
			{ ok: false, part: 'payload', field: 'entryDate' }
		);
	});

	it('names no field when the payload as a whole is refused', () => {
		const nameless = { firstName: ' ', nickname: '' };
		expect(readCommand({ ...good, type: 'contact.add', payload: nameless })).toEqual({
			ok: false,
			part: 'payload',
			field: null
		});
	});

	it('tells a bad envelope from a bad payload, the payload first when both are', () => {
		expect(readCommand({ ...good, id: 'not-an-id' })).toEqual({ ok: false, part: 'envelope' });
		expect(
			readCommand({ ...good, id: 'not-an-id', payload: { ...good.payload, body: '' } })
		).toMatchObject({ ok: false, part: 'payload' });
	});

	it('knows every command that travels as JSON, so none is refused as an unknown type', () => {
		for (const type of COMMAND_TYPES) {
			if (isPhotoCommandType(type)) continue;
			expect(readCommand({ ...good, type, payload: {} })).not.toEqual({
				ok: false,
				part: 'envelope'
			});
		}
	});
});

describe('a queue an older release left on a phone (docs/dev/08 §8.12)', () => {
	for (const fixture of OUTBOX_FIXTURES) {
		it(`reads every command of version ${fixture.version}, migrated, as a queueable command`, () => {
			for (const { command } of migrateOutbox(fixture.items)) {
				const parsed = parseCommand(command);
				expect(parsed?.id).toBe(command.id);
				expect(parsed && isQueueable(parsed.type)).toBe(true);
			}
		});
	}
});

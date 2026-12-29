import { unexpectedLog } from '#lib/server/domain/testing/index.js';
import { entryDigest } from '#lib/server/domain/journal/journal.js';
import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import { TranslatableError } from '#lib/i18n/translatable.js';
import { phrase } from '#lib/i18n/phrase.js';
import type { Locale } from '#lib/i18n/locales.js';
import { mentionToken } from '#lib/mentions/mentions.js';
import type { CommandHandlers } from '#lib/server/domain/commands/dispatch.js';
import type { Contact } from '#lib/server/domain/contacts/contacts.js';
import type { JournalRepository } from '#lib/server/domain/journal/journal.js';
import type { HeldEntry } from '#lib/server/domain/journal/written.js';
import { createImmichMediaSigner } from '#lib/server/domain/immich/signed-media.js';
import {
	commandDepsWith,
	contactRepositoryWith,
	fixedClock,
	inMemoryContactDirectory,
	inMemoryContactNames,
	inMemoryReceipts,
	journalRepositoryWith,
	passThroughUnitOfWork,
	sequentialIds,
	somebody,
	someJournalEntry
} from '#lib/server/domain/testing/index.js';
import {
	answerOf,
	formOf,
	MEMBER,
	routeEvent,
	type EdgeAnswer,
	type FakeServices
} from '#lib/server/testing/index.js';
import { actions, load } from './+page.server';

// A person's journal page (docs/dev/02 §2.20): an entry's photos are the outbox's, never the form's.

const en = createTranslator('en');
const de = createTranslator('de');
const PAGE = { id: 'anna' };
const NOW = 5000;
const ENTRY_ID = '01HZZZZZZZZZZZZZZZZZZZZZZA';

/** Where every success lands: Anna's journal. */
const BACK: EdgeAnswer = { kind: 'redirect', status: 303, location: '/contacts/anna/journal' };

/** The refusal shown above the journal, with its status. */
const refused = (status: number, journalError: string): EdgeAnswer => ({
	kind: 'fail',
	status,
	data: { journalError }
});

const NOT_FOUND: EdgeAnswer = {
	kind: 'error',
	status: 404,
	message: en('errors.contact.notFound')
};

const ANNA: Contact = {
	id: 'anna',
	householdId: 'h1',
	createdBy: 'u1',
	visibility: 'shared',
	displayName: 'Anna Berg',
	firstName: 'Anna',
	lastName: 'Berg',
	nickname: null,
	description: null,
	howWeMet: null,
	metDate: null,
	metPlace: null,
	birthDate: null,
	recordedBirth: null,
	birthYearEstimate: null,
	birthdayMuted: false,
	birthDatePrecision: 'full',
	gender: null,
	createdAt: 0,
	updatedAt: 0,
	formerName: null,
	jobTitle: null,
	company: null,
	avatarPhotoId: 'av1',
	isDeceased: false,
	deathDate: null,
	archivedAt: null
};

/** Pia is private, so only a private entry may name her; two Thomases with nothing else typed. */
const PEOPLE = [
	somebody('anna', 'Anna Berg', { firstName: 'Anna', lastName: 'Berg' }),
	somebody('ben', 'Ben Brunner', { firstName: 'Ben', lastName: 'Brunner' }),
	somebody('t1', 'Thomas', { firstName: 'Thomas' }),
	somebody('t2', 'Thomas', { firstName: 'Thomas' }),
	somebody('pia', 'Pia Paul', { firstName: 'Pia', lastName: 'Paul', visibility: 'private' })
];

/** Anna, as the viewer sees her or not. */
const people = (visible = true) => ({
	contactDeps: {
		contacts: contactRepositoryWith({
			findByIdVisibleTo: async (_viewer, id) => (visible && id === ANNA.id ? ANNA : null)
		}),
		ids: sequentialIds(),
		clock: fixedClock(NOW)
	}
});

/** The journal's port over `entries`, its writes kept for the test. */
function journalOver(
	entries = [someJournalEntry('e1'), someJournalEntry('e2', { createdBy: 'u2' })],
	writes: Partial<JournalRepository> = {}
) {
	const edited: { id: string; title: string | null; body: string; updatedAt: number }[] = [];
	const mentioned: [string, string[]][] = [];
	const subjects: [string, readonly string[]][] = [];
	const unlinked: string[] = [];
	const journal = journalRepositoryWith({
		listForContactVisibleTo: async (_viewer, contactId) =>
			entries.filter((e) => e.contactId === contactId),
		updateOwn: async ({ authorId, id, title, body, updatedAt }) => {
			const own = entries.some((e) => e.id === id && e.createdBy === authorId);
			if (own) edited.push({ id, title, body, updatedAt });
			return own;
		},
		replaceMentions: async (_household, id, ids) => void mentioned.push([id, ids]),
		setSubjectsOwn: async ({ authorId, id, subjectIds }) => {
			const own = entries.some((e) => e.id === id && e.createdBy === authorId);
			if (own) subjects.push([id, subjectIds]);
			return own ? id : null;
		},
		replaceTags: async () => {},
		findRemovableBy: async (remover, id) =>
			entries.some((e) => e.id === id && e.createdBy === remover.id)
				? {
						id,
						contactId: 'c1',
						person: 'Mara',
						personVisibility: 'shared',
						authorId: remover.id,
						authorName: 'Ana'
					}
				: null,
		deleteRemovableBy: async (remover, id) =>
			entries.some((e) => e.id === id && e.createdBy === remover.id)
				? [{ filePath: `${id}.webp`, thumbPath: `${id}-thumb.webp` }]
				: null,
		...writes
	});
	const journalDeps = {
		journal,
		uow: passThroughUnitOfWork,
		media: { delete: async (path: string) => void unlinked.push(path) },
		log: unexpectedLog,
		ids: sequentialIds(),
		clock: fixedClock(NOW)
	};
	return { journalDeps, edited, mentioned, subjects, unlinked };
}

/** Runs `action` on Anna's journal with `form` posted, over `services`. */
const post = (
	action: (event: never) => unknown,
	services: FakeServices,
	form: FormData,
	locale: Locale = 'en'
) => answerOf(action(routeEvent({ services, params: PAGE, form, locale })));

describe('load', () => {
	function services(visible = true): FakeServices {
		const { journalDeps } = journalOver([
			someJournalEntry('e1', { body: `Met ${mentionToken('ben')} #Hike` }),
			someJournalEntry('e2', { createdBy: 'u2' }),
			someJournalEntry('elsewhere', { contactId: 'ben' })
		]);
		return {
			people: {
				...people(visible),
				contactNameDeps: { contactNames: inMemoryContactNames(PEOPLE) }
			},
			story: {
				journalDeps,
				entryTags: {
					listVisibleTo: async () => [],
					listOnContactVisibleTo: async (_viewer, contactId) =>
						contactId === 'anna'
							? [{ name: 'Hike', key: 'hike', count: 1, onlyPrivate: false }]
							: []
				}
			},
			media: {
				journalPhotos: {
					listJournalPhotos: async () => [{ id: 'p1', journalEntryId: 'e2' }],
					listJournalPhotosOfEntries: async () => []
				},
				entryImmichPhotos: { listOfEntries: async () => [] }
			},
			immich: null,
			household: {
				memberDeps: {
					members: {
						listMembers: async () => [],
						listAuthors: async () => [
							{ id: MEMBER.id, name: MEMBER.name },
							{ id: 'u2', name: 'Ben Brunner' }
						]
					}
				}
			}
		};
	}

	it('shows the person and their entries, each by its author and with its photos', async () => {
		const answer = await answerOf(load(routeEvent({ services: services(), params: PAGE })));
		expect(answer.kind).toBe('data');
		const data = (answer as { data: { contact: unknown; entries: unknown[] } }).data;
		expect(data.contact).toEqual({ id: 'anna', displayName: 'Anna Berg', avatarPhotoId: 'av1' });
		expect(data.entries).toEqual([
			expect.objectContaining({
				id: 'e1',
				author: null,
				mine: true,
				mentionNames: { ben: 'Ben Brunner' },
				photos: []
			}),
			expect.objectContaining({ id: 'e2', author: 'Ben', mine: false, photos: ['p1'] })
		]);
	});

	it("offers the person's tags and filters the entries by the one the address names", async () => {
		const url = '/contacts/anna/journal?tag=HIKE';
		const answer = await answerOf(load(routeEvent({ services: services(), params: PAGE, url })));
		const data = (answer as { data: { tags: unknown; activeTags: unknown; entries: unknown[] } })
			.data;
		expect(data.tags).toEqual([{ name: 'Hike', key: 'hike', count: 1, onlyPrivate: false }]);
		expect(data.activeTags).toEqual([{ key: 'hike', name: 'Hike' }]);
		expect(data.entries).toEqual([expect.objectContaining({ id: 'e1' })]);
	});

	it("names the days of the viewer's own moments, those a tag filter hides included", async () => {
		const url = '/contacts/anna/journal?tag=nirgends';
		const answer = await answerOf(load(routeEvent({ services: services(), params: PAGE, url })));
		expect(answer).toMatchObject({
			kind: 'data',
			data: {
				entries: [],
				ownMoments: [{ id: 'e1', day: '2026-10-09', visibility: 'shared' }]
			}
		});
	});

	it('answers a person the viewer may not see as not there', async () => {
		const answer = await answerOf(load(routeEvent({ services: services(false), params: PAGE })));
		expect(answer).toEqual(NOT_FOUND);
	});

	it('sends somebody not signed in to log in', async () => {
		const answer = await answerOf(load(routeEvent({ services: {}, user: null, params: PAGE })));
		expect(answer).toEqual({ kind: 'redirect', status: 302, location: '/login' });
	});
});

describe('save', () => {
	const entry = { commandId: ENTRY_ID, entryDate: '2026-10-09', body: 'A walk by the river' };
	const written = { entryId: 'e1', anchorContactId: 'anna', visibility: 'shared' as const };
	const writing = (): Partial<CommandHandlers> => ({ 'journal.write': async () => written });
	const photo = {
		image: new File([new Uint8Array([1, 2])], 'a.webp'),
		thumb: new File([new Uint8Array([3])], 'a-thumb.webp'),
		width: '800',
		height: '600'
	};

	/** Posts `form` to save over handlers the test names; returns the receipt book too. */
	async function save(
		form: FormData,
		handlers: Partial<CommandHandlers>,
		{ visible = true, locale = 'en' as Locale } = {}
	) {
		const receipts = inMemoryReceipts();
		const services = {
			people: people(visible),
			offline: { commandDeps: commandDepsWith(handlers, receipts) }
		};
		return { answer: await post(actions.save!, services, form, locale), receipts };
	}

	it("writes the entry under the id the form named, about the address's person", async () => {
		const payloads: unknown[] = [];
		const { answer, receipts } = await save(formOf(entry), {
			'journal.write': async (_actor, payload) => {
				payloads.push(payload);
				return written;
			}
		});
		expect(answer).toEqual(BACK);
		expect(payloads).toEqual([expect.objectContaining({ contactId: 'anna', body: entry.body })]);
		expect(await receipts.find(ENTRY_ID)).toMatchObject({ status: 'applied' });
	});

	it('gives a form posted without JavaScript an id of its own', async () => {
		const { commandId: _, ...withoutId } = entry;
		const { answer } = await save(formOf(withoutId), writing());
		expect(answer).toEqual(BACK);
	});

	it('answers a person the viewer may not see as not there, and writes nothing', async () => {
		const { answer } = await save(formOf(entry), {}, { visible: false });
		expect(answer).toEqual(NOT_FOUND);
	});

	it('sends somebody not signed in to log in', async () => {
		const answer = await answerOf(
			actions.save!(routeEvent({ services: {}, user: null, params: PAGE, form: formOf(entry) }))
		);
		expect(answer).toEqual({ kind: 'redirect', status: 302, location: '/login' });
	});

	describe('a form that does not read', () => {
		const refusals = [
			['no text', { body: '' }, 'errors.note.empty'],
			['a day that is no day', { entryDate: 'soon' }, 'errors.journal.badDay'],
			['a visibility it does not know', { visibility: 'secret' }, 'errors.journal.couldNotSave'],
			['a command id that is not one', { commandId: 'nope' }, 'errors.journal.couldNotSave']
		] as const;
		for (const [what, change, key] of refusals) {
			it(`says what is wrong with ${what}, and writes nothing`, async () => {
				const { answer } = await save(formOf({ ...entry, ...change }), {});
				expect(answer).toEqual(refused(400, en(key)));
			});
		}

		it('says it in the reader’s language', async () => {
			const { answer } = await save(
				formOf({ ...entry, visibility: 'secret' }),
				{},
				{ locale: 'de' }
			);
			expect(answer).toEqual(refused(400, de('errors.journal.couldNotSave')));
		});
	});

	it('says why the entry was refused, in the reader’s language', async () => {
		const { answer } = await save(
			formOf(entry),
			{
				'journal.write': async () => {
					throw new TranslatableError(phrase('errors.contact.notFound'), 'Refused');
				}
			},
			{ locale: 'de' }
		);
		expect(answer).toEqual(refused(400, de('errors.contact.notFound')));
	});

	it('says it could not save while the same entry is still being saved', async () => {
		const receipts = inMemoryReceipts();
		await receipts.claim({
			id: ENTRY_ID,
			memberId: MEMBER.id,
			householdId: MEMBER.householdId,
			type: 'journal.write',
			claimedAt: 0
		});
		const services = {
			people: people(),
			offline: { commandDeps: commandDepsWith(writing(), receipts) }
		};
		const answer = await post(actions.save!, services, formOf(entry));
		expect(answer).toEqual(refused(400, en('errors.journal.couldNotSave')));
	});

	// Photo-like fields are passed over, so a resent form cannot store them twice.
	it('writes the entry and adds no photo, when the form carries photo fields', async () => {
		const photos: unknown[] = [];
		const { answer, receipts } = await save(formOf({ ...entry, ...photo }), {
			...writing(),
			'moment.photo': async (_actor, payload) => {
				photos.push(payload);
				return 'stored-photo';
			}
		});
		expect(answer).toEqual(BACK);
		expect(await receipts.find(ENTRY_ID)).toMatchObject({ status: 'applied' });
		expect(photos).toEqual([]);
	});
});

describe('edit', () => {
	const change = { id: 'e1', title: 'Sunday', body: 'A walk with @BenBrunner' };

	/** Posts `form` to edit over the journal and the people the viewer can see. */
	async function edit(form: FormData, journal = journalOver(), { locale = 'en' as Locale } = {}) {
		const services: FakeServices = {
			story: { journalDeps: journal.journalDeps },
			people: {
				contactDirectoryDeps: { directory: inMemoryContactDirectory(PEOPLE) },
				namesakeContextDeps: {
					contextReads: {
						listTiesOfVisibleTo: async () => [],
						listMembershipsOfVisibleTo: async () => []
					},
					selfContactOf: async () => null,
					clock: fixedClock(NOW)
				}
			}
		};
		return post(actions.edit!, services, form, locale);
	}

	it('changes the text of an own entry, links whom it names, and goes back', async () => {
		const journal = journalOver();
		const answer = await edit(formOf(change), journal);
		expect(answer).toEqual(BACK);
		expect(journal.edited).toEqual([
			{ id: 'e1', title: 'Sunday', body: `A walk with ${mentionToken('ben')}`, updatedAt: NOW }
		]);
		expect(journal.mentioned).toEqual([['e1', ['ben']]]);
	});

	it('does not link the person the journal is about', async () => {
		const journal = journalOver();
		await edit(formOf({ ...change, body: `${mentionToken('anna')} and @BenBrunner` }), journal);
		expect(journal.mentioned).toEqual([['e1', ['ben']]]);
	});

	it('keeps the people it is about when the form names none', async () => {
		const journal = journalOver();
		await edit(formOf(change), journal);
		expect(journal.subjects).toEqual([['e1', ['anna']]]);
	});

	it('gives the entry the people the author chose, the first its anchor', async () => {
		const journal = journalOver();
		const form = formOf(change);
		for (const id of ['ben', 'anna']) form.append('subjectIds', id);
		expect(await edit(form, journal)).toEqual(BACK);
		expect(journal.subjects).toEqual([['e1', ['ben', 'anna']]]);
	});

	it('refuses a private person in a shared moment before writing anything', async () => {
		const journal = journalOver();
		const form = formOf(change);
		for (const id of ['anna', 'pia']) form.append('subjectIds', id);
		const answer = await edit(form, journal, { locale: 'de' });
		expect(answer).toEqual(refused(400, de('errors.journal.subjectNotAllowed')));
		expect(journal.edited).toEqual([]);
	});

	it('clears a title left empty', async () => {
		const journal = journalOver();
		await edit(formOf({ ...change, title: '' }), journal);
		expect(journal.edited[0]!.title).toBeNull();
	});

	it('refuses an entry by another member before writing anything', async () => {
		// The port would take it: the edge's own check is what refuses.
		const written: string[] = [];
		const journal = journalOver(undefined, {
			updateOwn: async ({ id }) => {
				written.push(id);
				return true;
			}
		});
		const answer = await edit(formOf({ ...change, id: 'e2' }), journal);
		expect(answer).toEqual(refused(404, en('errors.journal.gone')));
		expect(written).toEqual([]);
	});

	it('names only the people the entry’s own audience may name', async () => {
		const journal = journalOver([
			someJournalEntry('e1'),
			someJournalEntry('e3', { visibility: 'private' })
		]);
		await edit(formOf({ id: 'e1', body: 'Tea with @PiaPaul' }), journal);
		await edit(formOf({ id: 'e3', body: 'Tea with @PiaPaul' }), journal);
		expect(journal.edited.map((e) => e.body)).toEqual([
			'Tea with @PiaPaul',
			`Tea with ${mentionToken('pia')}`
		]);
		expect(journal.mentioned).toEqual([
			['e1', []],
			['e3', ['pia']]
		]);
	});

	it('answers an entry that is not there as gone, in the reader’s language', async () => {
		const answer = await edit(formOf({ ...change, id: 'gone' }), journalOver(), { locale: 'de' });
		expect(answer).toEqual(refused(404, de('errors.journal.gone')));
	});

	it('answers an entry that went while it was edited as gone', async () => {
		const answer = await edit(
			formOf(change),
			journalOver(undefined, { updateOwn: async () => false })
		);
		expect(answer).toEqual(refused(404, en('errors.journal.gone')));
	});

	it('asks which one a typed namesake means, in the reader’s language', async () => {
		const journal = journalOver();
		const answer = await edit(formOf({ ...change, body: 'Tea with @Thomas' }), journal, {
			locale: 'de'
		});
		expect(answer).toMatchObject({ kind: 'fail', status: 400 });
		const said = (answer as { data: { journalError: string } }).data.journalError;
		// Up to the people it names, whom `resolve-for-audience.test.ts` pins.
		const [lead] = de('errors.mention.ambiguous', {
			handle: 'Thomas',
			count: 2,
			people: '|'
		}).split('|');
		expect(said).toStartWith(lead!);
		expect(journal.edited).toEqual([]);
	});

	it('lets a breakage of ours through to the error handler, rather than calling it a refusal', async () => {
		const answer = edit(
			formOf(change),
			journalOver(undefined, {
				updateOwn: async () => {
					throw new Error('disk full');
				}
			})
		);
		await expect(answer).rejects.toThrow('disk full');
	});

	describe('a form that does not read', () => {
		for (const locale of ['en', 'de'] as const) {
			const say = createTranslator(locale);
			it(`asks for text when there are only spaces, in ${locale}, and writes nothing`, async () => {
				const journal = journalOver();
				const answer = await edit(formOf({ ...change, body: '   ' }), journal, { locale });
				expect(answer).toEqual(refused(400, say('errors.note.empty')));
				expect(journal.edited).toEqual([]);
			});

			// Forms the page never posts get the general sentence.
			const unposted = [
				['no entry', { title: 'Sunday', body: 'A walk' }],
				['no text field', { id: 'e1', title: 'Sunday' }]
			] as const;
			for (const [what, form] of unposted) {
				it(`asks to check a form with ${what}, in ${locale}`, async () => {
					const answer = await edit(formOf(form), journalOver(), { locale });
					expect(answer).toEqual(refused(400, say('errors.form.checkAndRetry')));
				});
			}
		}
	});

	it('sends somebody not signed in to log in', async () => {
		const answer = await answerOf(
			actions.edit!(routeEvent({ services: {}, user: null, params: PAGE, form: formOf(change) }))
		);
		expect(answer).toEqual({ kind: 'redirect', status: 302, location: '/login' });
	});
});

describe('delete', () => {
	const remove = (form: FormData, journal = journalOver(), locale: Locale = 'en') =>
		post(
			actions.delete!,
			{ story: { journalDeps: journal.journalDeps }, immich: null },
			form,
			locale
		);

	it('removes an own entry with the files of its photos, and goes back', async () => {
		const journal = journalOver();
		expect(await remove(formOf({ id: 'e1' }), journal)).toEqual(BACK);
		expect(journal.unlinked).toEqual(['e1.webp', 'e1-thumb.webp']);
	});

	it("answers an entry that is gone, or another member's, as gone — never as removed", async () => {
		const journal = journalOver();
		expect(await remove(formOf({ id: 'e2' }), journal)).toEqual(
			refused(404, en('errors.journal.gone'))
		);
		expect(await remove(formOf({ id: 'gone' }), journal, 'de')).toEqual(
			refused(404, de('errors.journal.gone'))
		);
		expect(journal.unlinked).toEqual([]);
	});

	it('asks to check a form that names no entry, in the reader’s language', async () => {
		expect(await remove(formOf({}))).toEqual(refused(400, en('errors.form.checkAndRetry')));
		expect(await remove(formOf({}), journalOver(), 'de')).toEqual(
			refused(400, de('errors.form.checkAndRetry'))
		);
	});

	const written = JSON.stringify({
		digest: entryDigest('as saved', ['c1']),
		photos: [],
		immichTokens: []
	});

	it('removes for an undo only an entry that still holds what its save wrote', async () => {
		const held = (body: string) =>
			journalOver(undefined, {
				deleteRemovableBy: async (_remover, _id, _audit, onlyIf) =>
					onlyIf?.({ subjectKey: 'c1', title: null, body, photos: [], immichAssetIds: [] })
						? []
						: 'changed'
			});
		expect(await remove(formOf({ id: 'e1', written }), held('as saved'))).toEqual(BACK);
		expect(await remove(formOf({ id: 'e1', written }), held('as saved, and more'))).toEqual({
			kind: 'fail',
			status: 409,
			data: { kept: true }
		});
	});

	describe('an undo of a moment with a device photo and an Immich photo', () => {
		const ASSET = '11111111-1111-4111-8111-111111111111';
		const DEVICE = { sizeBytes: 1200, width: 40, height: 30 };
		// Read a day after signing: an expired token still names its photo.
		const signer = createImmichMediaSigner({ secret: 's', clock: fixedClock(NOW) });
		const later = createImmichMediaSigner({ secret: 's', clock: fixedClock(NOW + 86_400_000) });
		const pick = () =>
			signer.sign({ kind: 'library', householdId: 'h1', assetId: ASSET, size: 'thumbnail' });

		/** The undo of a save that sent both, against an entry that now holds `held`. */
		async function undo(held: Partial<HeldEntry> = {}) {
			const journal = journalOver(undefined, {
				deleteRemovableBy: async (_remover, _id, _audit, onlyIf) =>
					onlyIf?.({
						subjectKey: 'c1',
						title: null,
						body: 'as saved',
						photos: [DEVICE],
						immichAssetIds: [ASSET],
						...held
					})
						? [{ filePath: 'lake.webp', thumbPath: 'lake-thumb.webp' }]
						: 'changed'
			});
			const sent = { digest: entryDigest('as saved', ['c1']), photos: [DEVICE] };
			const answer = await post(
				actions.delete!,
				{ story: { journalDeps: journal.journalDeps }, immich: { signer: later } },
				formOf({ id: 'e1', written: JSON.stringify({ ...sent, immichTokens: [await pick()] }) })
			);
			return { answer, unlinked: journal.unlinked };
		}

		it('removes the entry, with the files of the device photo', async () => {
			expect(await undo()).toEqual({ answer: BACK, unlinked: ['lake.webp', 'lake-thumb.webp'] });
		});

		const KEPT: { answer: EdgeAnswer; unlinked: string[] } = {
			answer: { kind: 'fail', status: 409, data: { kept: true } },
			unlinked: []
		};

		it('keeps an entry that got another device photo meanwhile', async () => {
			expect(await undo({ photos: [DEVICE, { ...DEVICE, sizeBytes: 900 }] })).toEqual(KEPT);
		});

		it('keeps an entry that got another Immich photo meanwhile', async () => {
			const other = '22222222-2222-4222-8222-222222222222';
			expect(await undo({ immichAssetIds: [ASSET, other] })).toEqual(KEPT);
		});
	});

	it('refuses an undo it cannot read, removing nothing', async () => {
		const journal = journalOver();
		expect(await remove(formOf({ id: 'e1', written: '{' }), journal)).toEqual(
			refused(400, en('errors.form.checkAndRetry'))
		);
		expect(journal.unlinked).toEqual([]);
	});

	it('sends somebody not signed in to log in', async () => {
		const answer = await answerOf(
			actions.delete!(
				routeEvent({ services: {}, user: null, params: PAGE, form: formOf({ id: 'e1' }) })
			)
		);
		expect(answer).toEqual({ kind: 'redirect', status: 302, location: '/login' });
	});
});

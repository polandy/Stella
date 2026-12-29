import { entryDigest } from '../journal/journal';
import { describe, expect, it } from 'bun:test';
import type { Viewer } from '../../access/visibility';
import type { Contact, ContactSummary, NewContact } from '../contacts/contacts';
import type { JournalAuthor, JournalEntry, NewJournalEntry } from '../journal/journal';
import { NeedsSomethingToKnowThemByError } from '../contacts/create-contact';
import { AmbiguousMentionError } from '../mentions/resolve-for-audience';
import { ContactGoneError } from '../contacts/require-visible';
import { MomentNeedsPersonError, captureMoment, type CaptureMomentDeps } from './moments';
import { InvalidJournalDayError } from '../journal/journal';
import { JournalSubjectNotAllowedError } from '../journal/subjects';
import { contactRepositoryWith, inMemoryKinshipGraph, passThroughUnitOfWork } from '../testing';

const author: JournalAuthor & { locale: 'en' } = {
	userId: 'u1',
	householdId: 'h1',
	defaultVisibility: 'shared',
	locale: 'en'
};

function summary(c: NewContact): ContactSummary {
	return {
		id: c.id,
		displayName: c.displayName,
		firstName: c.firstName,
		lastName: c.lastName,
		nickname: c.nickname,
		formerName: null,
		jobTitle: null,
		company: null,
		description: c.description,
		metPlace: c.metPlace ?? null,
		metDate: c.metDate ?? null,
		visibility: c.visibility,
		avatarPhotoId: null,
		birthDate: c.birthDate ?? null,
		recordedBirth: null
	};
}

function fakes(seedContacts: Partial<NewContact>[] = []) {
	let n = 0;
	const contacts: NewContact[] = seedContacts.map((c, i) => ({
		id: c.id ?? `c${i}`,
		householdId: 'h1',
		createdBy: c.createdBy ?? 'u2',
		visibility: c.visibility ?? 'shared',
		displayName: c.displayName ?? 'Someone',
		firstName: c.firstName ?? null,
		lastName: c.lastName ?? null,
		nickname: null,
		description: null,
		birthDate: null,
		birthDatePrecision: 'full',
		gender: null,
		howWeMet: null,
		metDate: null,
		metPlace: null,
		createdAt: 0,
		updatedAt: 0
	}));
	const entries: JournalEntry[] = [];
	const mentions = new Map<string, string[]>();
	const visible = (v: Viewer, c: NewContact) =>
		c.householdId === v.householdId && (c.visibility === 'shared' || c.createdBy === v.id);

	const deps: CaptureMomentDeps = {
		contacts: contactRepositoryWith({
			async insert(c) {
				contacts.push(c);
			},
			async findByIdVisibleTo(v, id) {
				const c = contacts.find((x) => x.id === id);
				return c && visible(v, c) ? ({ ...c, avatarPhotoId: null } as Contact) : null;
			}
		}),
		// Over the same list the inserts land in: a moment reads it again after creating people.
		directory: {
			async listVisibleTo(v) {
				return contacts.filter((c) => visible(v, c)).map(summary);
			}
		},
		uow: passThroughUnitOfWork,
		journal: {
			async findDay(p) {
				return (
					entries.find(
						(e) =>
							e.createdBy === p.authorId &&
							[...e.subjectIds].sort().join(',') === [...p.subjectIds].sort().join(',') &&
							e.entryDate === p.entryDate &&
							e.visibility === p.visibility
					) ?? null
				);
			},
			async insert(e: NewJournalEntry) {
				entries.push({ ...e });
			},
			async updateBody(p) {
				const e = entries.find((x) => x.id === p.id)!;
				e.body = p.body;
				e.updatedAt = p.updatedAt;
			},
			async updateOwn(p) {
				const e = entries.find((x) => x.id === p.id && x.createdBy === p.authorId);
				if (!e) return false;
				e.title = p.title;
				e.body = p.body;
				e.updatedAt = p.updatedAt;
				return true;
			},
			async listForContactVisibleTo() {
				return [];
			},
			async listPageForContactVisibleTo() {
				return [];
			},
			async findRemovableBy() {
				return null;
			},
			async deleteRemovableBy() {
				return null;
			},
			async replaceMentions(_household, id, ids) {
				mentions.set(id, ids);
			},
			async replaceTags() {},
			async setSubjectsOwn() {
				return null;
			},
			async listMentionedContactIds(id) {
				return mentions.get(id) ?? [];
			}
		},
		kinship: inMemoryKinshipGraph(),
		ids: { next: () => `id${++n}` },
		clock: { now: () => 1_000 }
	};
	return { deps, contacts, entries, mentions };
}

const base = { entryDate: '2026-09-03', visibility: 'shared' as const, newPeople: [] as string[] };

describe('captureMoment', () => {
	it.each(['2026-02-31', '2026-13-99'])(
		'refuses the day %s and creates nobody',
		async (entryDate) => {
			const f = fakes([{ id: 'marco', displayName: 'Marco' }]);
			await expect(
				captureMoment(f.deps, author, {
					...base,
					entryDate,
					body: 'Lunch with @Marco and @Julia',
					newPeople: ['Julia']
				})
			).rejects.toBeInstanceOf(InvalidJournalDayError);
			expect(f.contacts).toHaveLength(1);
			expect(f.entries).toHaveLength(0);
		}
	);

	it('anchors the entry on the first person mentioned and links the others', async () => {
		const f = fakes([
			{ id: 'julia', displayName: 'Julia Meier', firstName: 'Julia', lastName: 'Meier' },
			{ id: 'marco', displayName: 'Marco Berger', firstName: 'Marco', lastName: 'Berger' }
		]);
		const result = await captureMoment(f.deps, author, {
			...base,
			body: 'Met @JuliaMeier at the lake, she is @MarcoBerger’s sister'
		});

		expect(result.anchorContactId).toBe('julia');
		expect(result.mentionedContactIds).toEqual(['marco']);
		expect(result.linkSuggestion).toEqual(['julia', 'marco']);
		expect(f.entries).toHaveLength(1);
		expect(f.entries[0].contactId).toBe('julia');
		expect(f.entries[0].body).toBe(
			'Met @{contact:julia} at the lake, she is @{contact:marco}’s sister'
		);
		expect(f.mentions.get(result.entryId)).toEqual(['marco']);
	});

	it('says by digest what it wrote, which an entry the day already held no longer matches', async () => {
		const f = fakes([{ id: 'marco', displayName: 'Marco' }]);
		const first = await captureMoment(f.deps, author, { ...base, body: '@Marco came' });
		expect(first.writtenDigest).toBe(entryDigest(f.entries[0]!.body, ['marco']));
		const second = await captureMoment(f.deps, author, { ...base, body: '@Marco left' });
		expect(second.writtenDigest).toBe(entryDigest('@{contact:marco} left', ['marco']));
		expect(second.writtenDigest).not.toBe(entryDigest(f.entries[0]!.body, ['marco']));
	});

	it('creates a name an older build queued by its handle, when it is a whole name', async () => {
		const f = fakes([{ id: 'marco', displayName: 'Marco' }]);
		const result = await captureMoment(f.deps, author, {
			...base,
			body: '@JuliaMeier is @Marco’s sister',
			newPeople: ['Julia Meier']
		});

		expect(result.createdContactIds).toHaveLength(1);
		const julia = f.contacts.find((c) => c.displayName === 'Julia Meier')!;
		expect(julia.createdBy).toBe('u1');
		expect(julia.visibility).toBe('shared');
		expect(result.anchorContactId).toBe(julia.id);
		expect(f.entries[0].body).toBe(`@{contact:${julia.id}} is @{contact:marco}’s sister`);
	});

	it('refuses a bare first name an older build queued, saving nothing (docs/dev/02 §2.2.3)', async () => {
		const f = fakes([{ id: 'marco', displayName: 'Marco' }]);
		await expect(
			captureMoment(f.deps, author, {
				...base,
				body: '@Julia is @Marco’s sister',
				newPeople: ['Julia']
			})
		).rejects.toBeInstanceOf(NeedsSomethingToKnowThemByError);
		expect(f.contacts).toHaveLength(1);
		expect(f.entries).toHaveLength(0);
	});

	it('creates queued people only if they are mentioned and not already someone visible', async () => {
		const f = fakes([{ id: 'marco', displayName: 'Marco' }]);
		await captureMoment(f.deps, author, {
			...base,
			body: 'Lunch with @Marco',
			newPeople: ['Marco', 'Nobody', 'marco']
		});
		expect(f.contacts).toHaveLength(1);
	});

	it('creates no one for a handle typed without the accents of someone already there', async () => {
		const f = fakes([{ id: 'odile', displayName: 'Odile Lefèvre' }]);
		await captureMoment(f.deps, author, {
			...base,
			body: 'Coffee with @OdileLefevre',
			newPeople: ['Odile Lefevre']
		});
		expect(f.contacts.map((c) => c.id)).toEqual(['odile']);
		expect(f.entries).toHaveLength(1);
	});

	it('rejects a moment that mentions nobody, without creating or saving anything', async () => {
		const f = fakes([{ id: 'marco', displayName: 'Marco' }]);
		await expect(
			captureMoment(f.deps, author, { ...base, body: 'A day at the lake', newPeople: ['Julia'] })
		).rejects.toBeInstanceOf(MomentNeedsPersonError);
		await expect(captureMoment(f.deps, author, { ...base, body: '   ' })).rejects.toBeInstanceOf(
			MomentNeedsPersonError
		);
		expect(f.contacts).toHaveLength(1);
		expect(f.entries).toHaveLength(0);
	});

	it('asks which one when a typed handle is two people, creating and saving nothing', async () => {
		const f = fakes([
			{ id: 'thomas-hut', displayName: 'Thomas', firstName: 'Thomas' },
			{ id: 'thomas-lenk', displayName: 'Thomas', firstName: 'Thomas' }
		]);
		await expect(
			captureMoment(f.deps, author, {
				...base,
				body: 'Hut with @Thomas and @Julia',
				newPeople: ['Julia']
			})
		).rejects.toBeInstanceOf(AmbiguousMentionError);
		expect(f.contacts).toHaveLength(2);
		expect(f.entries).toHaveLength(0);
	});

	it('creates a person named in the moment with their description, beside a namesake already there', async () => {
		const f = fakes([{ id: 'thomas-hut', displayName: 'Thomas', firstName: 'Thomas' }]);
		const result = await captureMoment(f.deps, author, {
			...base,
			body: 'Met @{contact:new:k1} at the lake, not @{contact:thomas-hut}',
			newPeople: [
				{ key: 'k1', firstName: 'Thomas', lastName: null, description: 'Swims at the Marzili' },
				{ key: 'k2', firstName: 'Unused', lastName: null, description: null }
			]
		});

		expect(result.createdContactIds).toHaveLength(1);
		const created = f.contacts.find((c) => c.id === result.createdContactIds[0])!;
		expect(created).toMatchObject({
			displayName: 'Thomas',
			firstName: 'Thomas',
			description: 'Swims at the Marzili',
			visibility: 'shared'
		});
		expect(result.anchorContactId).toBe(created.id);
		expect(f.entries[0].body).toBe(
			`Met @{contact:${created.id}} at the lake, not @{contact:thomas-hut}`
		);
		expect(f.contacts.some((c) => c.firstName === 'Unused')).toBe(false);
	});

	it('lands a picked namesake in their own journal, by the id the picker wrote', async () => {
		const f = fakes([
			{ id: 'thomas-hut', displayName: 'Thomas', firstName: 'Thomas' },
			{ id: 'thomas-lenk', displayName: 'Thomas', firstName: 'Thomas' }
		]);
		const result = await captureMoment(f.deps, author, {
			...base,
			body: 'Coffee with @{contact:thomas-lenk}'
		});
		expect(result.anchorContactId).toBe('thomas-lenk');
	});

	it('does not let a shared moment reference a private person', async () => {
		const f = fakes([
			{ id: 'secret', displayName: 'Sam', visibility: 'private', createdBy: 'u1' },
			{ id: 'marco', displayName: 'Marco' }
		]);
		const result = await captureMoment(f.deps, author, { ...base, body: '@Sam met @Marco' });
		expect(result.anchorContactId).toBe('marco');
		expect(f.entries[0].body).toBe('@Sam met @{contact:marco}');
	});

	it('lets a private moment reference a private person and creates new people private', async () => {
		const f = fakes([{ id: 'secret', displayName: 'Sam', visibility: 'private', createdBy: 'u1' }]);
		const result = await captureMoment(f.deps, author, {
			...base,
			visibility: 'private',
			body: '@Sam and @{contact:new:k1}',
			newPeople: [{ key: 'k1', firstName: 'Kim', lastName: null, description: 'From yoga' }]
		});
		expect(result.anchorContactId).toBe('secret');
		expect(f.contacts.find((c) => c.displayName === 'Kim')!.visibility).toBe('private');
		expect(f.entries[0].visibility).toBe('private');
	});

	it('appends a second moment about the same person on the same day instead of replacing the first', async () => {
		const f = fakes([
			{ id: 'julia', displayName: 'Julia' },
			{ id: 'marco', displayName: 'Marco' },
			{ id: 'lena', displayName: 'Lena' }
		]);
		const first = await captureMoment(f.deps, author, { ...base, body: 'Met @Julia with @Marco' });
		f.entries[0].title = 'Lake day';
		const second = await captureMoment(f.deps, author, {
			...base,
			body: '@Julia called, @Lena says hi'
		});

		expect(second.entryId).toBe(first.entryId);
		expect(f.entries).toHaveLength(1);
		expect(f.entries[0].body).toBe(
			'Met @{contact:julia} with @{contact:marco}\n\n@{contact:julia} called, @{contact:lena} says hi'
		);
		expect(f.entries[0].title).toBe('Lake day');
		expect(f.mentions.get(first.entryId)).toEqual(['marco', 'lena']);
		// The result still describes the moment just written, not the whole day.
		expect(second.mentionedContactIds).toEqual(['lena']);
	});

	it('keeps moments on other days or with another visibility in their own entries', async () => {
		const f = fakes([{ id: 'julia', displayName: 'Julia' }]);
		await captureMoment(f.deps, author, { ...base, body: 'Lunch with @Julia' });
		await captureMoment(f.deps, author, {
			...base,
			entryDate: '2026-09-04',
			body: 'Tea with @Julia'
		});
		await captureMoment(f.deps, author, {
			...base,
			visibility: 'private',
			body: 'Worried about @Julia'
		});

		expect(f.entries.map((e) => e.body)).toEqual([
			'Lunch with @{contact:julia}',
			'Tea with @{contact:julia}',
			'Worried about @{contact:julia}'
		]);
	});

	it('offers no link when only one person is involved', async () => {
		const f = fakes([{ id: 'marco', displayName: 'Marco' }]);
		const result = await captureMoment(f.deps, author, { ...base, body: 'Coffee with @Marco' });
		expect(result.linkSuggestion).toBeNull();
		expect(f.mentions.get(result.entryId)).toEqual([]);
	});
});

describe('captureMoment and the link it offers', () => {
	const family = () =>
		fakes([
			{ id: 'lena', displayName: 'Lena' },
			{ id: 'noah', displayName: 'Noah' },
			{ id: 'mia', displayName: 'Mia' }
		]);
	const linked = (...pairs: [string, string][]) =>
		inMemoryKinshipGraph({ storedPairs: pairs.map(([a, b]) => ({ a, b })) });
	const trio = { ...base, body: '@Lena, @Noah and @Mia baked' };

	it('offers the anchor and the first person mentioned while nobody is linked', async () => {
		const result = await captureMoment(family().deps, author, trio);
		expect(result.linkSuggestion).toEqual(['lena', 'noah']);
	});

	it('offers the second person mentioned when the first is linked already', async () => {
		const deps = { ...family().deps, kinship: linked(['noah', 'lena']) };
		const result = await captureMoment(deps, author, trio);
		expect(result.linkSuggestion).toEqual(['lena', 'mia']);
		expect(result.mentionedContactIds).toEqual(['noah', 'mia']);
	});

	it('offers nothing when the anchor is linked with everybody mentioned', async () => {
		const deps = { ...family().deps, kinship: linked(['lena', 'noah'], ['mia', 'lena']) };
		expect((await captureMoment(deps, author, trio)).linkSuggestion).toBeNull();
	});

	it('weighs the links from the page’s person, not from the first one mentioned', async () => {
		const deps = { ...family().deps, kinship: linked(['lena', 'noah']) };
		const result = await captureMoment(deps, author, {
			...base,
			body: '@Lena and @Noah baked',
			anchorId: 'mia'
		});
		expect(result.linkSuggestion).toEqual(['mia', 'lena']);
	});

	it('asks for the links the writer may see', async () => {
		const asked: Viewer[] = [];
		const deps: CaptureMomentDeps = {
			...family().deps,
			kinship: {
				loadKinshipGraphVisibleTo: async (viewer) => {
					asked.push(viewer);
					return linked().loadKinshipGraphVisibleTo(viewer);
				}
			}
		};
		await captureMoment(deps, author, trio);
		expect(asked).toEqual([{ id: 'u1', householdId: 'h1' }]);
	});
});

describe('captureMoment with an anchor', () => {
	const people = [
		{ id: 'markus', displayName: 'Markus Brunner', firstName: 'Markus', lastName: 'Brunner' },
		{ id: 'noah', displayName: 'Noah Brunner', firstName: 'Noah', lastName: 'Brunner' }
	];

	it('lands in the anchor’s journal with no mention at all', async () => {
		const f = fakes(people);
		const result = await captureMoment(f.deps, author, {
			...base,
			body: 'Coffee after training',
			anchorId: 'markus'
		});

		expect(result.anchorContactId).toBe('markus');
		expect(result.mentionedContactIds).toEqual([]);
		expect(f.entries[0].contactId).toBe('markus');
		expect(f.mentions.get(result.entryId)).toEqual([]);
	});

	it('keeps everyone named as a mention, even when they are named first', async () => {
		const f = fakes(people);
		const result = await captureMoment(f.deps, author, {
			...base,
			body: '@NoahBrunner had his tournament, @MarkusBrunner drove',
			anchorId: 'markus'
		});

		expect(result.anchorContactId).toBe('markus');
		// The anchor named in the text is the entry's subject, not a reference to itself.
		expect(result.mentionedContactIds).toEqual(['noah']);
		expect(f.entries[0].contactId).toBe('markus');
		expect(f.mentions.get(result.entryId)).toEqual(['noah']);
	});

	it('creates a person queued with it and mentions them beside the anchor', async () => {
		const f = fakes(people);
		const result = await captureMoment(f.deps, author, {
			...base,
			body: 'Met @{contact:new:k1} at training',
			anchorId: 'markus',
			newPeople: [{ key: 'k1', firstName: 'Lea', lastName: 'Graf', description: null }]
		});

		expect(result.createdContactIds).toHaveLength(1);
		expect(result.anchorContactId).toBe('markus');
		expect(result.mentionedContactIds).toEqual(result.createdContactIds);
	});

	it('refuses an anchor the author cannot see, creating nobody', async () => {
		const f = fakes([...people, { id: 'hidden', displayName: 'Hidden', visibility: 'private' }]);
		await expect(
			captureMoment(f.deps, author, {
				...base,
				body: 'Met @{contact:new:k1}',
				anchorId: 'hidden',
				newPeople: [{ key: 'k1', firstName: 'Lea', lastName: 'Graf', description: null }]
			})
		).rejects.toBeInstanceOf(ContactGoneError);
		expect(f.contacts).toHaveLength(3);
		expect(f.entries).toHaveLength(0);
	});

	it('lets a shared moment land on an anchor only its author can see, as the journal page does', async () => {
		// The audience rule (docs/dev/02 §2.20.1) is for mentions; the anchor's own visibility bounds who reads their journal (docs/dev/03 §3.7).
		const f = fakes([
			...people,
			{ id: 'mine', displayName: 'Mine Only', visibility: 'private', createdBy: author.userId }
		]);
		const result = await captureMoment(f.deps, author, {
			...base,
			body: 'Coffee with @NoahBrunner',
			anchorId: 'mine'
		});

		expect(result.anchorContactId).toBe('mine');
		expect(f.entries[0]).toMatchObject({ contactId: 'mine', visibility: 'shared' });
		expect(result.mentionedContactIds).toEqual(['noah']);
	});

	it('joins the anchor’s day slot like any other addition (§2.20)', async () => {
		const f = fakes(people);
		await captureMoment(f.deps, author, { ...base, body: 'Morning run', anchorId: 'markus' });
		await captureMoment(f.deps, author, { ...base, body: 'Evening call', anchorId: 'markus' });

		expect(f.entries).toHaveLength(1);
		expect(f.entries[0].body).toContain('Morning run');
		expect(f.entries[0].body).toContain('Evening call');
	});
});

describe('captureMoment with further subjects', () => {
	const home = [
		{ id: 'markus', displayName: 'Markus Brunner', firstName: 'Markus', lastName: 'Brunner' },
		{ id: 'sandra', displayName: 'Sandra Brunner', firstName: 'Sandra', lastName: 'Brunner' },
		{ id: 'lea', displayName: 'Lea Brunner', firstName: 'Lea', lastName: 'Brunner' },
		{
			id: 'jonas',
			displayName: 'Jonas Brunner',
			firstName: 'Jonas',
			lastName: 'Brunner',
			visibility: 'private' as const,
			createdBy: author.userId
		}
	];

	it('is one entry about the anchor and every chip', async () => {
		const f = fakes(home);
		const result = await captureMoment(f.deps, author, {
			...base,
			body: 'Raclette evening',
			anchorId: 'markus',
			subjectIds: ['sandra', 'lea']
		});

		expect(f.entries).toHaveLength(1);
		expect(f.entries[0]).toMatchObject({
			contactId: 'markus',
			subjectIds: ['markus', 'sandra', 'lea']
		});
		expect(result.mentionedContactIds).toEqual([]);
		expect(result.writtenDigest).toBe(entryDigest('Raclette evening', ['markus', 'sandra', 'lea']));
	});

	it('takes the first mention as the anchor on Home, the chips beside it', async () => {
		const f = fakes(home);
		const result = await captureMoment(f.deps, author, {
			...base,
			body: 'Raclette with @MarkusBrunner',
			subjectIds: ['sandra']
		});

		expect(result.anchorContactId).toBe('markus');
		expect(f.entries[0].subjectIds).toEqual(['markus', 'sandra']);
	});

	it('stores no mention of a subject named with @', async () => {
		const f = fakes(home);
		const result = await captureMoment(f.deps, author, {
			...base,
			body: '@LeaBrunner read her horse story',
			anchorId: 'markus',
			subjectIds: ['lea']
		});

		expect(result.mentionedContactIds).toEqual([]);
		expect(f.mentions.get(result.entryId)).toEqual([]);
	});

	it('keeps a solo note and the family evening of one day apart', async () => {
		const f = fakes(home);
		await captureMoment(f.deps, author, { ...base, body: 'Solo run', anchorId: 'markus' });
		await captureMoment(f.deps, author, {
			...base,
			body: 'Family evening',
			anchorId: 'markus',
			subjectIds: ['sandra']
		});

		expect(f.entries).toHaveLength(2);
	});

	it('refuses a private person in a shared moment, creating nobody', async () => {
		const f = fakes(home);
		await expect(
			captureMoment(f.deps, author, {
				...base,
				body: 'Met @{contact:new:k1}',
				anchorId: 'markus',
				subjectIds: ['jonas'],
				newPeople: [{ key: 'k1', firstName: 'Nina', lastName: 'Graf', description: null }]
			})
		).rejects.toBeInstanceOf(JournalSubjectNotAllowedError);
		expect(f.contacts).toHaveLength(home.length);
		expect(f.entries).toHaveLength(0);
	});

	it('takes a private person in a private moment', async () => {
		const f = fakes(home);
		await captureMoment(f.deps, author, {
			...base,
			body: 'Quiet evening',
			visibility: 'private',
			anchorId: 'markus',
			subjectIds: ['jonas']
		});

		expect(f.entries[0].subjectIds).toEqual(['markus', 'jonas']);
	});
});

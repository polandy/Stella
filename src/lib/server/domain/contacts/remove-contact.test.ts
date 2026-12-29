import { unexpectedLog } from '../testing';
import { describe, expect, it } from 'bun:test';
import type { Visibility } from '../../access/visibility';
import type { ActivityOf } from '../activity/activity';
import type { Contact, ContactRepository, DeletedContactMedia, MergePair } from './contacts';
import { MergeRevealsPrivateError, MergeWouldHideRecordsError } from './merge-plan';
import { deleteContact, mergeContacts } from './remove-contact';
import { contactRepositoryWith, fixedClock, sequentialIds } from '../testing';

const NOW = 1_700_000_000_000;
const clock = fixedClock(NOW);

// Deleting and merging are an admin's (docs/dev/02 §2.2); `member` is the one refused for the role.
const viewer = { id: 'user-1', householdId: 'household-1', isAdmin: true };
const member = { ...viewer, isAdmin: false };

const existing: Contact = {
	id: 'contact-1',
	householdId: 'household-1',
	createdBy: 'user-1',
	visibility: 'shared',
	displayName: 'Hans Müller',
	firstName: 'Hans',
	lastName: 'Müller',
	nickname: null,
	formerName: null,
	description: 'Nachbar',
	howWeMet: null,
	metDate: null,
	metPlace: null,
	birthDate: null,
	recordedBirth: null,
	birthYearEstimate: null,
	birthdayMuted: false,
	birthDatePrecision: 'full',
	gender: null,
	jobTitle: null,
	company: null,
	avatarPhotoId: null,
	isDeceased: false,
	deathDate: null,
	archivedAt: null,
	createdAt: 1,
	updatedAt: 1
};

// The log entry is written with the delete: once the contact is gone, nothing else says they were there.
describe('deleteContact', () => {
	function deletableRepo(found: Contact | null, media: DeletedContactMedia[] = []) {
		const deleted: { id: string; audit: ActivityOf<'contact.deleted'> }[] = [];
		const repo = contactRepositoryWith({
			findByIdVisibleTo: async () => found,
			deleteDeletableBy: async (_viewer, id, audit) => {
				if (found === null) return null;
				deleted.push({ id, audit });
				return media;
			}
		});
		return { repo, deleted };
	}

	const files = [{ filePath: 'a.jpg', thumbPath: 'a-thumb.jpg' }];

	it('deletes the contact and says so in the log, in the household and the viewer name', async () => {
		const f = deletableRepo(existing);
		const removedFiles: string[] = [];

		expect(
			await deleteContact(
				{
					contacts: f.repo,
					photoFiles: { delete: async (p: string) => void removedFiles.push(p) },
					log: unexpectedLog,
					ids: sequentialIds('log-1'),
					clock
				},
				viewer,
				'contact-1'
			)
		).toBe(true);

		expect(f.deleted).toEqual([
			{
				id: 'contact-1',
				audit: {
					id: 'log-1',
					householdId: 'household-1',
					actorId: 'user-1',
					createdAt: NOW,
					event: {
						kind: 'contact.deleted',
						contactId: 'contact-1',
						displayName: 'Hans Müller',
						visibility: 'shared'
					}
				}
			}
		]);
	});

	it('mirrors a private contact visibility, so the log says no more than the record did', async () => {
		const f = deletableRepo({ ...existing, visibility: 'private' });

		await deleteContact(
			{
				contacts: f.repo,
				photoFiles: { delete: async () => {} },
				log: unexpectedLog,
				ids: sequentialIds('log-1'),
				clock
			},
			viewer,
			'contact-1'
		);

		expect(f.deleted[0].audit.event.visibility).toBe('private');
	});

	it('removes the bytes of every photo that hung off them, after the row is gone', async () => {
		const f = deletableRepo(existing, files);
		const removedFiles: string[] = [];

		await deleteContact(
			{
				contacts: f.repo,
				photoFiles: { delete: async (p: string) => void removedFiles.push(p) },
				log: unexpectedLog,
				ids: sequentialIds('log-1'),
				clock
			},
			viewer,
			'contact-1'
		);

		expect(removedFiles).toEqual(['a.jpg', 'a-thumb.jpg']);
	});

	it('deletes nothing for a contact the viewer may not see', async () => {
		const f = deletableRepo(null);
		const removedFiles: string[] = [];
		const deps = {
			contacts: f.repo,
			photoFiles: { delete: async (p: string) => void removedFiles.push(p) },
			log: unexpectedLog,
			ids: sequentialIds('log-1'),
			clock
		};

		expect(await deleteContact(deps, viewer, 'contact-1')).toBe(false);
		expect(f.deleted).toEqual([]);
		expect(removedFiles).toEqual([]);

		// positive control: the same call against a visible contact does delete.
		const visible = deletableRepo(existing, files);
		await deleteContact({ ...deps, contacts: visible.repo }, viewer, 'contact-1');
		expect(visible.deleted).toHaveLength(1);
		expect(removedFiles).toEqual(['a.jpg', 'a-thumb.jpg']);
	});

	it('deletes nothing for a member, even of a contact they see and made', async () => {
		const f = deletableRepo(existing, files);
		const removedFiles: string[] = [];
		const deps = {
			contacts: f.repo,
			photoFiles: { delete: async (p: string) => void removedFiles.push(p) },
			log: unexpectedLog,
			ids: sequentialIds('log-1'),
			clock
		};

		expect(await deleteContact(deps, member, 'contact-1')).toBe(false);
		expect(f.deleted).toEqual([]);
		expect(removedFiles).toEqual([]);

		// positive control: the same contact, deleted by an admin.
		expect(await deleteContact(deps, viewer, 'contact-1')).toBe(true);
	});
});

// The use-case decides the log and whose answers win; collisions are the repository's, covered by the integration spec.
describe('mergeContacts', () => {
	function mergeableRepo(pair: MergePair | null) {
		const merges: {
			keepId: string;
			mergedId: string;
			profile: unknown;
			audit: ActivityOf<'contact.merged'>;
		}[] = [];
		const repo = contactRepositoryWith({
			readForMerge: async () => pair,
			mergeMergeableBy: async (_v, keepId, mergedId, profile, audit) => {
				merges.push({ keepId, mergedId, profile, audit });
				return true;
			}
		});
		return { repo, merges };
	}

	const blank = {
		firstName: null,
		lastName: null,
		nickname: null,
		prefix: null,
		suffix: null,
		formerName: null,
		gender: null,
		pronouns: null,
		description: null,
		avatarPhotoId: null,
		birthDate: null,
		birthDatePrecision: 'full' as const,
		birthYearEstimate: null,
		birthdayMuted: false,
		isDeceased: false,
		deathDate: null,
		jobTitle: null,
		company: null,
		howWeMet: null,
		metDate: null,
		metPlace: null,
		withoutLastNameAt: null
	};

	const access = (visibility: Visibility) => ({
		householdId: 'household-1',
		ownerId: 'user-1',
		visibility
	});

	const pair: MergePair = {
		keep: {
			access: access('shared'),
			displayName: 'Hans Müller',
			profile: { ...blank, firstName: 'Hans' }
		},
		mergedAway: {
			access: access('shared'),
			displayName: 'Hansueli M.',
			profile: { ...blank, lastName: 'Müller', jobTitle: 'Schreiner' }
		}
	};

	const deps = (repo: ContactRepository) => ({
		contacts: repo,
		ids: sequentialIds('log-1'),
		clock
	});

	it('hands the repository the combined profile and a log entry naming both', async () => {
		const f = mergeableRepo(pair);

		expect(await mergeContacts(deps(f.repo), viewer, 'keep', 'dup')).toBe(true);
		expect(f.merges).toHaveLength(1);
		expect(f.merges[0].profile).toMatchObject({ firstName: 'Hans', jobTitle: 'Schreiner' });
		expect(f.merges[0].audit).toEqual({
			id: 'log-1',
			householdId: 'household-1',
			actorId: 'user-1',
			createdAt: NOW,
			event: {
				kind: 'contact.merged',
				keepId: 'keep',
				mergedAwayId: 'dup',
				keep: 'Hans Müller',
				mergedAway: 'Hansueli M.',
				visibility: 'shared'
			}
		});
	});

	it('mirrors the survivor visibility, so the log says no more than they do', async () => {
		const f = mergeableRepo({
			keep: { ...pair.keep, access: access('private') },
			mergedAway: { ...pair.mergedAway, access: access('private') }
		});

		await mergeContacts(deps(f.repo), viewer, 'keep', 'dup');

		expect(f.merges[0].audit.event.visibility).toBe('private');
	});

	it('refuses a shared record merged into a private one, naming both, and merges nothing', async () => {
		const f = mergeableRepo({ ...pair, keep: { ...pair.keep, access: access('private') } });

		const refused = mergeContacts(deps(f.repo), viewer, 'keep', 'dup');

		await expect(refused).rejects.toBeInstanceOf(MergeWouldHideRecordsError);
		await expect(refused).rejects.toThrow(/Hans Müller.*Hansueli M\./);
		expect(f.merges).toEqual([]);
	});

	describe('a private record into a shared one', () => {
		const privateIntoShared: MergePair = {
			...pair,
			mergedAway: { ...pair.mergedAway, access: access('private'), displayName: 'Geheim G.' }
		};

		it('asks for confirmation, naming both, and merges nothing before it', async () => {
			const f = mergeableRepo(privateIntoShared);

			const refused = mergeContacts(deps(f.repo), viewer, 'keep', 'dup');

			await expect(refused).rejects.toBeInstanceOf(MergeRevealsPrivateError);
			await expect(refused).rejects.toThrow(/Geheim G\..*Hans Müller|Hans Müller.*Geheim G\./);
			expect(f.merges).toEqual([]);
		});

		it('merges once confirmed, as a shared row that does not name the private contact', async () => {
			const f = mergeableRepo(privateIntoShared);

			expect(await mergeContacts(deps(f.repo), viewer, 'keep', 'dup', true)).toBe(true);

			expect(f.merges).toHaveLength(1);
			expect(f.merges[0].audit.event).toEqual({
				kind: 'contact.merged',
				keepId: 'keep',
				mergedAwayId: 'dup',
				keep: 'Hans Müller',
				mergedAway: null,
				visibility: 'shared'
			});
			expect(JSON.stringify(f.merges[0].audit)).not.toContain('Geheim');
		});

		it('needs no confirmation for shared into shared or private into private', async () => {
			const shared = mergeableRepo(pair);
			expect(await mergeContacts(deps(shared.repo), viewer, 'keep', 'dup')).toBe(true);
			const priv = mergeableRepo({
				keep: { ...pair.keep, access: access('private') },
				mergedAway: { ...pair.mergedAway, access: access('private') }
			});
			expect(await mergeContacts(deps(priv.repo), viewer, 'keep', 'dup')).toBe(true);
		});
	});

	it('refuses a pair the viewer cannot reach, and merges nothing', async () => {
		const f = mergeableRepo(null);

		expect(await mergeContacts(deps(f.repo), viewer, 'keep', 'dup')).toBe(false);
		expect(f.merges).toEqual([]);

		// positive control: a reachable pair does merge.
		const reachable = mergeableRepo(pair);
		expect(await mergeContacts(deps(reachable.repo), viewer, 'keep', 'dup')).toBe(true);
		expect(reachable.merges).toHaveLength(1);
	});

	it('refuses a member, who sees both, and merges nothing', async () => {
		const f = mergeableRepo(pair);

		expect(await mergeContacts(deps(f.repo), member, 'keep', 'dup')).toBe(false);
		expect(f.merges).toEqual([]);

		// positive control: the same pair, merged by an admin.
		expect(await mergeContacts(deps(f.repo), viewer, 'keep', 'dup')).toBe(true);
	});

	it('refuses to merge a record into itself before reading anything', async () => {
		const f = mergeableRepo(pair);

		expect(await mergeContacts(deps(f.repo), viewer, 'same', 'same')).toBe(false);
		expect(f.merges).toEqual([]);
	});
});

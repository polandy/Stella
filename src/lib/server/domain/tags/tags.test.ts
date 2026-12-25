import { describe, expect, it } from 'bun:test';
import { fixedClock, sequentialIds } from '../testing';
import {
	assignTagByName,
	TagGoneError,
	pruneOrphanTags,
	resolveTagColor,
	unassignTag,
	type NewTag,
	type Tag,
	type TagRepository
} from './tags';

describe('resolveTagColor', () => {
	it('accepts a Catppuccin accent name', () => {
		expect(resolveTagColor('mauve')).toBe('mauve');
	});

	it('defaults when none is given', () => {
		expect(resolveTagColor(undefined)).toBe('blue');
		expect(resolveTagColor('')).toBe('blue');
	});

	it('rejects an unknown colour', () => {
		expect(() => resolveTagColor('chartreuse')).toThrow();
	});
});

const clock = fixedClock(1_700_000_000_000);

/** The repository's writes, recorded in order: which calls were made is what these tests assert. */
function fakeRepo(existing: Tag | null = null, assignmentsLeft = 0) {
	const calls: string[] = [];
	let inserted: NewTag | null = null;
	const repo: TagRepository = {
		findByName: async () => existing,
		insert: async (t) => {
			inserted = t;
			calls.push('insert');
		},
		assign: async (contactId, tagId) => {
			calls.push(`assign:${contactId}:${tagId}`);
		},
		unassign: async (contactId, tagId) => {
			calls.push(`unassign:${contactId}:${tagId}`);
		},
		countAssignments: async () => assignmentsLeft,
		deleteOrphans: async (householdId) => {
			calls.push(`prune:${householdId}`);
			return 0;
		},
		deleteTag: async (householdId, tagId) => {
			calls.push(`delete:${householdId}:${tagId}`);
		}
	};
	return {
		repo,
		calls,
		get inserted() {
			return inserted;
		}
	};
}

const deps = (repo: TagRepository, id = 'tag-1') => ({ tags: repo, ids: sequentialIds(id), clock });

describe('assignTagByName', () => {
	it('creates a new tag then assigns it', async () => {
		const f = fakeRepo(null);
		const id = await assignTagByName(
			deps(f.repo),
			'household-1',
			'contact-1',
			'  Ski Club  ',
			'green'
		);
		expect(id).toBe('tag-1');
		expect(f.inserted).toMatchObject({
			id: 'tag-1',
			householdId: 'household-1',
			name: 'Ski Club',
			color: 'green'
		});
		expect(f.calls).toEqual(['insert', 'assign:contact-1:tag-1']);
	});

	it('reuses an existing tag by name (no insert)', async () => {
		const existing: Tag = {
			id: 'tag-existing',
			householdId: 'household-1',
			name: 'Ski Club',
			color: 'green'
		};
		const f = fakeRepo(existing);
		const id = await assignTagByName(deps(f.repo), 'household-1', 'contact-1', 'ski club');
		expect(id).toBe('tag-existing');
		expect(f.calls).toEqual(['assign:contact-1:tag-existing']);
	});

	it('makes no tag for one that was chosen and went, or carries another name now', async () => {
		const gone = fakeRepo(null);
		await expect(
			assignTagByName(deps(gone.repo), 'h', 'c', 'Ski Club', null, 'tag-old')
		).rejects.toBeInstanceOf(TagGoneError);
		const renamed = fakeRepo({ id: 'tag-new', householdId: 'h', name: 'Ski Club', color: 'green' });
		await expect(
			assignTagByName(deps(renamed.repo), 'h', 'c', 'Ski Club', null, 'tag-old')
		).rejects.toBeInstanceOf(TagGoneError);
		expect([gone.calls, renamed.calls]).toEqual([[], []]);
	});

	it('rejects a blank name', async () => {
		const f = fakeRepo(null);
		await expect(assignTagByName(deps(f.repo), 'h', 'c', '   ')).rejects.toThrow();
	});

	it('rejects an unknown colour', async () => {
		const f = fakeRepo(null);
		await expect(assignTagByName(deps(f.repo), 'h', 'c', 'Family', 'octarine')).rejects.toThrow();
	});
});

describe('unassignTag', () => {
	it('deletes the tag once nobody carries it any more', async () => {
		const f = fakeRepo(null, 0);
		await unassignTag(deps(f.repo), 'household-1', 'contact-1', 'tag-1');
		expect(f.calls).toEqual(['unassign:contact-1:tag-1', 'delete:household-1:tag-1']);
	});

	it('keeps a tag that is still on someone else', async () => {
		const f = fakeRepo(null, 1);
		await unassignTag(deps(f.repo), 'household-1', 'contact-1', 'tag-1');
		expect(f.calls).toEqual(['unassign:contact-1:tag-1']);
	});

	// The actor's household scopes the delete, never one read off the tag: a forged `tagId` must not pick its own scope.
	it("scopes the delete to the actor's household", async () => {
		const f = fakeRepo(null, 0);
		await unassignTag(deps(f.repo), 'household-1', 'contact-1', 'tag-elsewhere');
		expect(f.calls).toEqual([
			'unassign:contact-1:tag-elsewhere',
			'delete:household-1:tag-elsewhere'
		]);
	});
});

describe('pruneOrphanTags', () => {
	it('sweeps the household, for the tags a deleted contact left behind', async () => {
		const f = fakeRepo();
		await pruneOrphanTags(deps(f.repo), 'household-1');
		expect(f.calls).toEqual(['prune:household-1']);
	});
});

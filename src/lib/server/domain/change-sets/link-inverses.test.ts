import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { choiceOf, linkValue, RELATION_TYPES } from '../../../assistant/relations';
import type { Relation } from '../../../assistant/reading';
import type { Command, CommandPayloads, CommandType } from '../../../commands/commands';
import { inEnglish } from '../../../i18n/phrase';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { linkCommands as link, linkedDb } from '../testing/linked-db';
import { applyChangeSet, undoChangeSet, type ChangeSetItem } from './change-sets';
import { currentValue } from './expectations';
import { isInvertible } from './inverses';

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const byU2 = { ...actor, userId: 'u2' };
const { relationship, circle, circleMembership, tag, contactTag, contact } = schema;

let world: ReturnType<typeof linkedDb>;
beforeEach(() => {
	world = linkedDb(createServices);
});

const store = <T extends CommandType>(
	{ type, payload }: { type: T; payload: CommandPayloads[T] },
	by = actor
) => world.deps.handlers[type](by, payload);
const read = async (command: Command) =>
	(await currentValue(world.deps.reads, { id: 'u1', householdId: 'h1' }, command))?.current;
const add = async (a: string, relation: Relation, b: string) =>
	(await store(link.add(a, relation, b))).relationshipId;

const everything = () =>
	[relationship, circle, circleMembership, tag, contactTag].map((table) =>
		world.db.select().from(table).all()
	);
const links = () => world.db.select().from(relationship).all();

const applying = (items: ChangeSetItem[]) => {
	world.clock.advance(3_600_000);
	return applyChangeSet(world.deps, actor, { id: 'set-1', items });
};
/** Applies what the preview would send: each command with what is there now. */
async function apply(...commands: Command[]) {
	const items = [];
	for (const command of commands) items.push({ command, expect: (await read(command)) ?? null });
	expect(await applying(items)).toEqual({ status: 'applied', changeSetId: 'set-1' });
}
const undo = () => {
	world.clock.advance(3_600_000);
	return undoChangeSet(world.deps, actor, { id: 'set-1' });
};
const undone = { status: 'undone' as const, kept: [] };

describe('what a link, a circle or a tag is compared with', () => {
	it('a link added reads the same one from both ends, and no other', async () => {
		const asked = link.add('elias', 'aunt_uncle', 'theo');
		expect(await read(asked)).toBeNull();
		await store(asked);
		const { typeKey } = RELATION_TYPES.aunt_uncle;
		const there: Parameters<typeof linkValue>[0] = {
			...{ typeId: typeKey, typeKey, side: 'forward', category: 'family', status: 'current' },
			...{ label: 'Aunt / uncle of', otherLabel: 'Niece / nephew of', parentKind: null },
			...{ untilDate: null, description: null, sinceDate: null }
		};
		expect(await read(asked)).toBe(linkValue(there));
		expect(await read(link.add('theo', 'niece_nephew', 'elias'))).toBe(
			linkValue({ ...there, side: 'reverse', label: there.otherLabel, otherLabel: there.label })
		);
		expect(await read(link.add('theo', 'aunt_uncle', 'elias'))).toBeNull();
		expect(await read(link.add('elias', 'godparent', 'theo'))).toBeNull();
		expect(await read(link.add('elias', 'aunt_uncle', 'anna'))).toBeNull();
	});

	it('a type that reads alike from both ends is found from either', async () => {
		await add('theo', 'cousin', 'elias');
		for (const [a, b] of [
			['theo', 'elias'],
			['elias', 'theo']
		] as const)
			expect(await read(link.add(a, 'cousin', b))).toContain('"typeKey":"cousin"');
	});

	it('an edit and a removal read the very link they name, changed or gone', async () => {
		const id = await add('elias', 'aunt_uncle', 'theo');
		const before = await read(link.edit('elias', id));
		expect(before).toBe(await read(link.remove('elias', id)));
		await store(link.edit('elias', id, { description: 'Mamas Bruder' }));
		expect(await read(link.edit('elias', id))).toContain('Mamas Bruder');
		await store(link.remove('elias', id));
		expect(await read(link.edit('elias', id))).toBeNull();
	});

	it('a circle and a tag read their name while the person is in it', async () => {
		expect([await read(link.join('lea', 'chor')), await read(link.tag('lea', 'velo'))]).toEqual([
			...[null, null]
		]);
		await store(link.join('lea', 'chor'));
		await store(link.tag('lea', 'velo'));
		expect([
			await read(link.join('lea', 'chor')),
			await read(link.leave('lea', 'chor')),
			await read(link.tag('lea', 'velo')),
			await read(link.untag('lea', 'velo'))
		]).toEqual(['Chor', 'Chor', 'velo', 'velo']);
		expect([await read(link.join('tom', 'chor')), await read(link.untag('tom', 'velo'))]).toEqual([
			...[null, 'velo']
		]);
	});

	it('says nothing of a circle out of the member’s sight', async () => {
		await store(link.join('lea', 'secret', 'Geheim'), byU2);
		expect(await read(link.leave('lea', 'secret'))).toBeNull();
	});
});

describe('undo of a link', () => {
	it('takes an added one off', async () => {
		const before = everything();
		await apply(link.add('elias', 'godparent', 'theo'));
		expect(links()).toMatchObject([
			{ fromContactId: 'elias', toContactId: 'theo', typeId: 'godparent_godchild' }
		]);
		expect(await undo()).toEqual(undone);
		expect(everything()).toEqual(before);
	});

	it.each([
		['changed', { typeChoice: choiceOf('godparent') }],
		['turned round', { typeChoice: choiceOf('niece_nephew') }],
		['ended', { status: 'former', untilDate: '2026-12-01' }]
	])('puts one %s back whole, its author and times too', async (_what, over) => {
		const id = await add('elias', 'aunt_uncle', 'theo');
		await store(link.edit('elias', id, { description: 'Mamas Bruder', sinceDate: '2020-01-01' }));
		const before = everything();
		await apply(link.edit('elias', id, over));
		expect(everything()).not.toEqual(before);
		expect(await undo()).toEqual(undone);
		expect(everything()).toEqual(before);
	});

	it('puts a removed one back with its id', async () => {
		const id = await add('elias', 'parent', 'theo');
		const before = everything();
		await apply(link.remove('theo', id));
		expect(links()).toEqual([]);
		expect(await undo()).toEqual(undone);
		expect(everything()).toEqual(before);
	});

	it('leaves one changed or gone since, and names the other person', async () => {
		const id = await add('elias', 'aunt_uncle', 'theo');
		await apply(link.edit('elias', id, { typeChoice: choiceOf('godparent') }));
		await store(link.edit('elias', id, { description: 'Taufe' }), byU2);
		const before = everything();
		const kept = [
			{ index: 0, type: 'relationship.edit' as const, contactId: 'elias', title: 'Theo' }
		];
		expect(await undo()).toEqual({ status: 'undone', kept });
		expect(everything()).toEqual(before);
	});

	it('does not put a couple back beside a new one, nor a link that stands again', async () => {
		const id = await add('elias', 'partner', 'anna');
		await apply(link.remove('elias', id));
		await add('elias', 'spouse', 'lea');
		expect(await undo()).toMatchObject({ kept: [{ type: 'relationship.remove', title: 'Anna' }] });
		expect(links()).toMatchObject([{ typeId: 'spouse' }]);
	});

	it.each([
		['the same', 'aunt_uncle'],
		['the opposite', 'niece_nephew']
	] as const)('does not put one back over %s one made since', async (_what, relation) => {
		const id = await add('elias', 'aunt_uncle', 'theo');
		await apply(link.remove('elias', id));
		await add('elias', relation, 'theo');
		expect(await undo()).toMatchObject({ kept: [{ type: 'relationship.remove' }] });
		expect(links()).toHaveLength(1);
	});

	it('leaves everything of somebody out of sight since', async () => {
		const id = await add('elias', 'aunt_uncle', 'theo');
		await apply(link.edit('elias', id, { status: 'former' }));
		const hidden = { visibility: 'private' as const, createdBy: 'u2' };
		world.db.update(contact).set(hidden).where(eq(contact.id, 'theo')).run();
		const before = everything();
		expect(await undo()).toMatchObject({ kept: [{ type: 'relationship.edit' }] });
		expect(everything()).toEqual(before);
	});

	it('a guard refuses the whole set with today’s words', async () => {
		await add('elias', 'spouse', 'anna');
		const before = everything();
		const items = [
			{ command: link.join('lea', 'chor'), expect: null },
			{ command: link.add('elias', 'partner', 'lea'), expect: null }
		];
		const outcome = await applying(items);
		if (outcome.status !== 'refused') throw new Error(outcome.status);
		expect(outcome.index).toBe(1);
		expect(inEnglish(outcome.reason)).toBe(
			'Elias is already with Anna, and that partnership still holds. Mark it as former first.'
		);
		expect(everything()).toEqual(before);
	});
});

describe('undo of a circle and a tag', () => {
	it('takes the person out again, the circle and the tag stay', async () => {
		const before = everything();
		await apply(link.join('lea', 'chor'), link.tag('lea', 'velo'));
		expect(everything()).not.toEqual(before);
		expect(await undo()).toEqual(undone);
		expect(everything()).toEqual(before);
	});

	it('puts the membership back whole, and the tag that went with its last carrier', async () => {
		await store(link.join('lea', 'chor'));
		world.db.update(circleMembership).set({ role: 'Alt', note: 'Dienstag' }).run();
		const before = everything();
		await apply(link.leave('lea', 'chor'), link.untag('tom', 'velo'));
		expect(everything().slice(2)).toEqual([[], [], []]);
		expect(await undo()).toEqual(undone);
		expect(everything()).toEqual(before);
	});

	it('gives a tag of that name made since rather than a second one', async () => {
		await apply(link.untag('tom', 'velo'));
		await store(link.tag('lea', undefined, 'Velo'));
		expect(await undo()).toEqual(undone);
		const tags = world.db.select().from(tag).all();
		expect(tags).toMatchObject([{ name: 'Velo' }]);
		expect(world.db.select().from(contactTag).all()).toHaveLength(2);
	});

	it('leaves what changed since: a role given, a circle deleted, a tag taken off', async () => {
		await apply(link.join('lea', 'chor'), link.tag('lea', 'velo'));
		world.db.update(circleMembership).set({ role: 'Alt' }).run();
		await store(link.untag('lea', 'velo'));
		expect(await undo()).toMatchObject({
			kept: [
				{ index: 0, type: 'circle.join', contactId: 'lea', title: 'Chor' },
				{ index: 1, type: 'tag.assign', contactId: 'lea', title: 'velo' }
			]
		});
		expect(world.db.select().from(circleMembership).all()).toHaveLength(1);
	});

	it('does not put a membership back into a circle that is gone', async () => {
		await store(link.join('lea', 'chor'));
		await apply(link.leave('lea', 'chor'));
		world.db.delete(circle).where(eq(circle.id, 'chor')).run();
		expect(await undo()).toMatchObject({ kept: [{ type: 'circle.leave' }] });
	});

	it('no set makes a circle or a tag by its name', async () => {
		const before = everything();
		for (const command of [link.join('lea', undefined, 'Neu'), link.tag('lea', undefined, 'neu')]) {
			expect(isInvertible(command)).toBe(false);
			expect(await applying([{ command, expect: null }])).toMatchObject({ status: 'refused' });
		}
		expect(everything()).toEqual(before);
	});
});

describe('one link, membership or tag changed twice in one set', () => {
	/** What the set answers, and that it wrote nothing. */
	async function refusedAsTwice(first: Command, second: Command) {
		const before = everything();
		const items = [];
		for (const command of [first, second])
			items.push({ command, expect: (await read(command)) ?? null });
		const outcome = await applying(items);
		expect(outcome).toMatchObject({ status: 'refused', index: 1 });
		expect(outcome.status === 'refused' && inEnglish(outcome.reason)).toBe(
			'Another row already changes this value. Save only one of them.'
		);
		expect(everything()).toEqual(before);
	}

	it('refuses the second row, whatever each of them does', async () => {
		const id = await add('elias', 'aunt_uncle', 'theo');
		const change = link.edit('elias', id, { typeChoice: choiceOf('godparent') });
		await refusedAsTwice(change, link.edit('elias', id, { status: 'former' }));
		await refusedAsTwice(change, link.remove('theo', id));
		await store(link.join('elias', 'chor'));
		await refusedAsTwice(link.leave('elias', 'chor'), link.leave('elias', 'chor'));
		await refusedAsTwice(link.untag('tom', 'velo'), link.untag('tom', 'velo'));
	});

	it('takes two links of one person, and two people out of one circle', async () => {
		const uncle = await add('elias', 'aunt_uncle', 'theo');
		const cousin = await add('elias', 'cousin', 'anna');
		await store(link.join('elias', 'chor'));
		await store(link.join('theo', 'chor'));
		await apply(
			link.remove('elias', uncle),
			link.remove('elias', cousin),
			link.leave('elias', 'chor'),
			link.leave('theo', 'chor')
		);
		expect(links()).toEqual([]);
		expect(world.db.select().from(circleMembership).all()).toEqual([]);
	});
});

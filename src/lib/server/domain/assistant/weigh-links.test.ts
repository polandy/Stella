import { beforeEach, describe, expect, it } from 'bun:test';
import { NO_ITEM } from '../../../assistant/person-proposals';
import type { LinkKind, MembershipKind, Proposal } from '../../../assistant/proposals';
import type { Relation } from '../../../assistant/reading';
import { NEW_LINK } from '../../../assistant/relations';
import { pairKey } from '../../../assistant/relation-change';
import type { CommandPayloads, CommandType } from '../../../commands/commands';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { commandWith } from '../testing/change-set-db';
import { linkCommands as link, linkedDb } from '../testing/linked-db';
import { weighRelated } from './weigh-links';

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const byU2 = { ...actor, userId: 'u2' };
const viewer = { id: 'u1', householdId: 'h1' };

let world: ReturnType<typeof linkedDb>;
beforeEach(() => {
	world = linkedDb(createServices);
});

const store = <T extends CommandType>(
	{ type, payload }: { type: T; payload: CommandPayloads[T] },
	by = actor
) => world.deps.handlers[type](by, payload);
const add = async (a: string, relation: Relation, b: string, by = actor) =>
	(await store(link.add(a, relation, b), by)).relationshipId;

const base = { ...NO_ITEM, text: '', said: '', day: null, dated: null, instead: null };
const saying = (
	a: string,
	relation: Relation | null,
	b: string,
	over: Partial<Proposal> & { kind?: LinkKind } = {}
): Proposal & { kind: LinkKind } => ({
	...{ ...base, key: '0', kind: 'link', relation },
	person: { status: 'known', id: a },
	other: { status: 'known', id: b },
	...over
});
async function weighed(proposal: Proposal & { kind: LinkKind }, locale: 'en' | 'de' = 'en') {
	const reads = world.deps.reads.related;
	const [one] = await weighRelated(reads, viewer, [proposal], [], locale);
	if (!one) throw new Error('Nothing weighed');
	return one;
}
const pairOf = async (proposal: Proposal & { kind: LinkKind }, locale?: 'en' | 'de') => {
	const { person, other } = proposal;
	if (person.status !== 'known' || other?.status !== 'known') throw new Error('An open person');
	return (await weighed(proposal, locale)).pairs?.[pairKey(person.id, other.id)];
};

describe('weighing a link', () => {
	it('tells the links on record once, and writes nothing', async () => {
		const id = await add('elias', 'aunt_uncle', 'theo');
		const all = () => world.db.select().from(schema.relationship).all();
		const before = all();
		const { links } = await weighed(saying('elias', 'godparent', 'theo'));
		expect(links?.ties).toMatchObject([
			{
				...{ id, a: 'elias', b: 'theo', side: 'forward', category: 'family' },
				...{ label: 'Aunt / uncle of', otherLabel: 'Niece / nephew of' }
			}
		]);
		expect(await pairOf(saying('elias', 'godparent', 'theo'))).toEqual({
			...{ workedOut: null, refused: {} }
		});
		expect(all()).toEqual(before);
	});

	it('hints at nobody the member cannot see', async () => {
		await add('eva', 'spouse', 'elias', byU2);
		const asked = saying('elias', 'spouse', 'anna');
		const { links } = await weighed(asked);
		expect(links?.ties).toEqual([]);
		expect(JSON.stringify(await weighed(asked))).not.toContain('eva');
		expect((await pairOf(asked))?.refused).toEqual({});
	});

	it('refuses a second couple in the member’s language, as the write would', async () => {
		await add('elias', 'spouse', 'anna');
		const asked = saying('elias', 'partner', 'lea');
		expect((await pairOf(asked))?.refused).toEqual({
			[NEW_LINK]:
				'Elias is already with Anna, and that partnership still holds. Mark it as former first.'
		});
		expect((await pairOf(asked, 'de'))?.refused[NEW_LINK]).toContain('Elias');
		expect((await pairOf(asked, 'de'))?.refused[NEW_LINK]).not.toContain('already');
		await expect(add('elias', 'partner', 'lea')).rejects.toThrow(
			'Elias is already with Anna, and that partnership still holds. Mark it as former first.'
		);
	});

	it('tells who has died, and lets the survivor have a new partner', async () => {
		await add('elias', 'spouse', 'anna');
		await store(
			commandWith('contact.setDeath', { contactId: 'anna', deceased: true, day: '2021-03-03' })
		);
		const asked = saying('elias', 'partner', 'lea');
		expect((await weighed(asked)).links?.lives).toEqual({
			anna: { isDeceased: true, deathDate: '2021-03-03' }
		});
		expect((await pairOf(asked))?.refused).toEqual({});
		await add('elias', 'partner', 'lea');
	});

	it('refuses a third parent', async () => {
		await add('elias', 'parent', 'theo');
		await add('anna', 'parent', 'theo');
		const refused = (await pairOf(saying('lea', 'parent', 'theo')))?.refused[NEW_LINK] ?? '';
		await expect(add('lea', 'parent', 'theo')).rejects.toThrow(refused);
		expect(refused).toContain('Theo');
	});

	it('refuses the correction that would double a link there, as the write would', async () => {
		const uncle = await add('elias', 'aunt_uncle', 'theo');
		await add('elias', 'godparent', 'theo');
		const asked = saying('elias', 'godparent', 'theo', { instead: 'aunt_uncle' });
		const refused = (await pairOf(asked))?.refused ?? {};
		expect(Object.keys(refused)).toEqual([uncle]);
		const edit = link.edit('elias', uncle, { typeChoice: 'forward:godparent_godchild' });
		await expect(store(edit)).rejects.toThrow(refused[uncle]);
	});

	it('refuses the flipped generation beside the link there, not in its place', async () => {
		const id = await add('elias', 'parent', 'theo');
		const refused = (await pairOf(saying('elias', 'child', 'theo')))?.refused ?? {};
		expect(Object.keys(refused)).toEqual([NEW_LINK]);
		await expect(add('elias', 'child', 'theo')).rejects.toThrow(refused[NEW_LINK]);
		await store(link.edit('elias', id, { typeChoice: 'reverse:parent_child' }));
	});

	it('says what Stella works out, and through whom', async () => {
		await add('anna', 'parent', 'theo');
		await add('anna', 'sibling', 'elias');
		expect(await pairOf(saying('elias', 'cousin', 'theo'))).toEqual({
			...{ refused: {}, workedOut: { term: 'niece-nephew', variant: 'neutral', via: ['Anna'] } }
		});
		// Told as well of a link to end, which is never the worked-out one.
		const end = await pairOf(saying('elias', null, 'theo', { kind: 'linkEnd' }));
		expect(end?.workedOut?.via).toEqual(['Anna']);
	});

	it('weighs every person an open name may mean, and the pickable ones’ links', async () => {
		await add('tom', 'friend', 'lea');
		const other = { status: 'open' as const, said: 'T', candidateIds: ['theo', 'tom', 'elias'] };
		const reads = world.deps.reads.related;
		const asked = saying('elias', 'friend', 'x', { other });
		const [one] = await weighRelated(reads, viewer, [asked], ['lea'], 'en');
		expect(Object.keys(one?.pairs ?? {})).toEqual([
			...[pairKey('elias', 'theo'), pairKey('elias', 'tom')]
		]);
		expect(one?.links?.ties).toHaveLength(1);
	});
});

describe('weighing a circle and a tag', () => {
	const naming = async (kind: MembershipKind, text: string) => {
		const person = { status: 'known' as const, id: 'lea' };
		const proposal = { ...base, key: '0', kind, text, person };
		const [one] = await weighRelated(world.deps.reads.related, viewer, [proposal], [], 'en');
		return one?.groups;
	};

	it('finds the one there is, slip and all, with whom the member sees in it', async () => {
		await store(link.join('lea', 'chor'));
		expect(await naming('circleJoin', 'Chro')).toEqual([
			{ id: 'chor', name: 'Chor', members: ['lea'] }
		]);
		expect(await naming('tagRemove', '#Velo')).toEqual([
			{ id: 'velo', name: 'velo', members: ['tom'] }
		]);
	});

	it('finds none for an unknown name, for a tag’s name as a circle, or for a circle out of sight', async () => {
		expect(await naming('circleJoin', 'Turnverein')).toEqual([]);
		expect(await naming('circleLeave', 'velo')).toEqual([]);
		expect(await naming('tagAdd', 'Chor')).toEqual([]);
		expect(await naming('circleJoin', 'Geheim')).toEqual([]);
	});
});

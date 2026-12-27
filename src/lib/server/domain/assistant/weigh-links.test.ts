import { beforeEach, describe, expect, it } from 'bun:test';
import { NO_ITEM } from '../../../assistant/person-proposals';
import type { LinkKind, MembershipKind, Proposal, SortedOut } from '../../../assistant/proposals';
import type { Relation } from '../../../assistant/reading';
import { NEW_LINK } from '../../../assistant/relations';
import { previewOf } from '../../../assistant/preview';
import { chosenAs, reviewOf, settledAs, type Review } from '../../../assistant/review';
import type { CommandPayloads, CommandType } from '../../../commands/commands';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { commandWith } from '../testing/change-set-db';
import { linkCommands as link, linkedDb } from '../testing/linked-db';
import { weighRelated } from './weigh-links';

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const byU2 = { ...actor, userId: 'u2' };
const GERMAN_REFUSAL =
	'Elias ist bereits mit Anna zusammen, und diese Partnerschaft besteht noch. Setze sie zuerst auf ehemalig.';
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
async function weighed(proposal: Proposal & { kind: LinkKind }) {
	const reads = world.deps.reads.related;
	const [one] = await weighRelated(reads, viewer, [proposal], []);
	if (!one) throw new Error('Nothing weighed');
	return one;
}
/** The row the member sees of it, after `pick`. */
async function rowOf(
	asked: Proposal & { kind: LinkKind },
	pick: (review: Review) => Review = (review) => review,
	locale: 'en' | 'de' = 'en'
) {
	const { links, ...proposal } = await weighed(asked);
	const sorted: SortedOut = {
		...{ intent: 'change', people: [], notYet: [], unread: 0, names: {}, context: {} },
		proposals: [proposal],
		...(links && { links })
	};
	const [row] = previewOf(pick(reviewOf(sorted, 'x')), {
		...{ photos: 0, anchorId: null, referenced: [], subjectIds: [], allowed: () => true, locale },
		visibility: 'shared'
	}).filter(({ action }) => action !== 'moment');
	if (!row) throw new Error('No row');
	return row;
}
const beside = (review: Review) => chosenAs(review, '0.atPerson', NEW_LINK);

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
		expect(await rowOf(saying('elias', 'godparent', 'theo'))).toMatchObject({
			...{ refusal: null, effects: [{ type: 'bothPages' }] }
		});
		expect(all()).toEqual(before);
	});

	it('hints at nobody the member cannot see', async () => {
		await add('eva', 'spouse', 'elias', byU2);
		const asked = saying('elias', 'spouse', 'anna');
		const { links } = await weighed(asked);
		expect(links?.ties).toEqual([]);
		expect(JSON.stringify(await weighed(asked))).not.toContain('eva');
		expect((await rowOf(asked)).refusal).toBeNull();
	});

	it('refuses a second couple in the member’s language, as the write would', async () => {
		await add('elias', 'spouse', 'anna');
		const asked = saying('elias', 'partner', 'lea');
		expect((await rowOf(asked)).refusal).toBe(
			'Elias is already with Anna, and that partnership still holds. Mark it as former first.'
		);
		expect((await rowOf(asked, undefined, 'de')).refusal).toBe(GERMAN_REFUSAL);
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
		expect((await weighed(asked)).links?.graph.people).toContainEqual(
			expect.objectContaining({ id: 'anna', isDeceased: true, deathDate: '2021-03-03' })
		);
		expect((await rowOf(asked)).refusal).toBeNull();
		await add('elias', 'partner', 'lea');
	});

	it('refuses a third parent', async () => {
		await add('elias', 'parent', 'theo');
		await add('anna', 'parent', 'theo');
		const refused = (await rowOf(saying('lea', 'parent', 'theo'))).refusal ?? '';
		await expect(add('lea', 'parent', 'theo')).rejects.toThrow(new Error(refused));
		expect(refused).toContain('Theo');
	});

	it('refuses the change that would double a link that ended, as the write would', async () => {
		const uncle = await add('elias', 'aunt_uncle', 'theo');
		const god = await add('elias', 'godparent', 'theo');
		await store(link.edit('elias', god, { status: 'former' }));
		const asked = saying('elias', 'godparent', 'theo', { instead: 'aunt_uncle' });
		const { refusal } = await rowOf(asked);
		const edit = link.edit('elias', uncle, { typeChoice: 'forward:godparent_godchild' });
		await expect(store(edit)).rejects.toThrow(new Error(refusal ?? ''));
	});

	it('refuses the flipped generation beside the link there, not in its place', async () => {
		const id = await add('elias', 'parent', 'theo');
		const asked = saying('elias', 'child', 'theo');
		expect((await rowOf(asked)).refusal).toBeNull();
		const { refusal } = await rowOf(asked, beside);
		await expect(add('elias', 'child', 'theo')).rejects.toThrow(new Error(refusal ?? ''));
		await store(link.edit('elias', id, { typeChoice: 'reverse:parent_child' }));
	});

	it('says what Stella works out, and through whom', async () => {
		await add('anna', 'parent', 'theo');
		await add('anna', 'sibling', 'elias');
		const worksOut = {
			type: 'worksOut' as const,
			personId: 'theo',
			role: 'Niece or nephew',
			via: ['Anna']
		};
		expect((await rowOf(saying('elias', 'cousin', 'theo'))).effects).toContainEqual({
			...{ ...worksOut, differs: true }
		});
		// Told as well of a link to end, which is never the worked-out one.
		const end = await rowOf(saying('elias', null, 'theo', { kind: 'linkEnd' }));
		expect(end.effects).toEqual([{ ...worksOut, differs: false }]);
	});

	it('weighs whoever the member picks, whom the text never meant', async () => {
		await add('elias', 'spouse', 'anna');
		await add('tom', 'friend', 'lea');
		const other = { status: 'open' as const, said: 'Zorb', candidateIds: [] };
		const asked = saying('lea', 'partner', 'x', { other });
		const picked = await rowOf(asked, (review) => settledAs(review, 'Zorb', 'elias'));
		expect(picked.blockedBy).toBe('refused');
		await expect(add('lea', 'partner', 'elias')).rejects.toThrow(new Error(picked.refusal ?? ''));
		const [one] = await weighRelated(world.deps.reads.related, viewer, [asked], ['tom']);
		expect(one?.links?.ties).toHaveLength(1);
	});
});

describe('weighing a circle and a tag', () => {
	const naming = async (kind: MembershipKind, text: string) => {
		const person = { status: 'known' as const, id: 'lea' };
		const proposal = { ...base, key: '0', kind, text, person };
		const [one] = await weighRelated(world.deps.reads.related, viewer, [proposal], []);
		return one?.groups;
	};

	it('finds the one there is, slip and all, with whom the member sees in it', async () => {
		await store(link.join('lea', 'chor'));
		expect(await naming('circleJoin', 'Chro')).toEqual([
			{ id: 'chor', name: 'Chor', members: ['lea'], roles: {} }
		]);
		expect(await naming('tagRemove', '#Velo')).toEqual([
			{ id: 'velo', name: 'velo', members: ['tom'] }
		]);
	});

	it('reads the role each member holds, for the kinds that change a circle', async () => {
		await store(
			commandWith('circle.join', { contactId: 'lea', circleName: 'Chor', role: 'Kassier' })
		);
		for (const kind of ['circleRename', 'circleRole', 'circleCreate'] as const)
			expect(await naming(kind, 'Chor')).toEqual([
				{ id: 'chor', name: 'Chor', members: ['lea'], roles: { lea: 'Kassier' } }
			]);
	});

	it('finds none for an unknown name, for a tag’s name as a circle, or for a circle out of sight', async () => {
		expect(await naming('circleJoin', 'Turnverein')).toEqual([]);
		expect(await naming('circleLeave', 'velo')).toEqual([]);
		expect(await naming('tagAdd', 'Chor')).toEqual([]);
		expect(await naming('circleJoin', 'Geheim')).toEqual([]);
	});
});

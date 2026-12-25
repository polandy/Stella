import { describe, expect, it } from 'bun:test';
import { createTranslator } from '../../../i18n/translate';
import type { KinshipGraph } from '../../../kinship/kinship';
import type { Viewer } from '../../access/visibility';
import {
	exclusionFactsFrom,
	guardExclusions,
	RelationshipExcludedError,
	type ExclusionSource
} from './exclusions';
import type { RelationshipType } from './relationships';

const t = createTranslator('en');
const viewer: Viewer = { id: 'u1', householdId: 'h1' };

const parentChild: RelationshipType = {
	id: 'rt-parent',
	householdId: null,
	key: 'parent_child',
	forwardLabel: 'Parent of',
	reverseLabel: 'Child of',
	category: 'family',
	symmetric: false,
	sortOrder: 0
};

const graph: KinshipGraph = {
	people: [
		{ id: 'lio', displayName: 'Lio' },
		{ id: 'anna', displayName: 'Anna' },
		{ id: 'bert', displayName: 'Bert' },
		{ id: 'carla', displayName: 'Carla' }
	],
	parentEdges: [
		{ parentId: 'anna', childId: 'lio' },
		{ parentId: 'bert', childId: 'lio' }
	],
	siblingEdges: [],
	partnerEdges: [],
	storedPairs: []
};

function source(load: () => Promise<KinshipGraph> = async () => graph): ExclusionSource {
	return {
		kinship: { loadKinshipGraphVisibleTo: load },
		ties: { listForContactVisibleTo: async () => [] }
	};
}

const carlaParentOfLio = { fromContactId: 'carla', toContactId: 'lio' };

describe('guardExclusions', () => {
	it('refuses a third parent, naming the child whose parents are on record', async () => {
		const refused = await guardExclusions(source(), viewer, carlaParentOfLio, parentChild, 'carla')
			.then(() => null)
			.catch((err: unknown) => err);

		expect(refused).toBeInstanceOf(RelationshipExcludedError);
		expect((refused as RelationshipExcludedError).reason).toBe('parentsComplete');
		expect((refused as RelationshipExcludedError).phrase(t)).toContain('Lio');
	});

	it('lets a failed read through as the failure it is, not as a refusal or a pass', async () => {
		const down = new Error('database is locked');
		const thrown = await guardExclusions(
			source(async () => {
				throw down;
			}),
			viewer,
			carlaParentOfLio,
			parentChild,
			'carla'
		)
			.then(() => null)
			.catch((err: unknown) => err);

		expect(thrown).toBe(down);
	});

	it('lets a former partner be added to someone who has a current one', async () => {
		const partner: RelationshipType = {
			id: 'rt-partner',
			householdId: null,
			key: 'partner',
			forwardLabel: 'Partner of',
			reverseLabel: 'Partner of',
			category: 'romantic',
			symmetric: true,
			sortOrder: 3
		};
		const withCurrentPartner: KinshipGraph = {
			...graph,
			partnerEdges: [{ a: 'anna', b: 'bert' }]
		};
		const claim = (former: boolean) =>
			guardExclusions(
				source(async () => withCurrentPartner),
				viewer,
				{ fromContactId: 'anna', toContactId: 'carla' },
				partner,
				'anna',
				{ former }
			)
				.then(() => null)
				.catch((err: unknown) => err);

		expect(await claim(true)).toBeNull();
		expect(await claim(false)).toBeInstanceOf(RelationshipExcludedError);
	});
});

describe('exclusionFactsFrom', () => {
	const facts = exclusionFactsFrom(
		{
			...graph,
			people: [...graph.people, { id: 'karl', displayName: 'Karl', isDeceased: true }],
			partnerEdges: [
				{ a: 'anna', b: 'karl', widowed: true, endDay: '2021-03-03', sinceDate: '1988-06-12' },
				{ a: 'bert', b: 'carla', former: true },
				{ a: 'bert', b: 'lio' }
			]
		},
		[],
		'lio'
	);

	it('carries the birth date of the person whose page it is', () => {
		const born = (subjectId: string) =>
			exclusionFactsFrom(
				{ ...graph, people: [{ id: 'lio', displayName: 'Lio', birthDate: '2015-05-20' }] },
				[],
				subjectId
			).subjectBirthDate;
		expect(born('lio')).toBe('2015-05-20');
		expect(born('anna')).toBeNull();
	});

	it('counts only partnerships that hold: a widowed one is kept apart, a former one is out', () => {
		expect(facts.romanticPairs).toEqual([{ a: 'bert', b: 'lio', sinceDate: null }]);
		expect(facts.widowedPairs).toEqual([
			{ a: 'anna', b: 'karl', sinceDate: '1988-06-12', endDay: '2021-03-03' }
		]);
	});

	it('names who has died, so a tie to them never counts as holding', () => {
		expect(facts.deceasedIds).toEqual(['karl']);
	});
});

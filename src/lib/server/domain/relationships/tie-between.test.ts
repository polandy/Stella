import { describe, expect, it } from 'bun:test';
import { kinshipGraphOf, type KinshipLinkRow } from '../../../kinship/graph-of';
import type { Viewer } from '../../access/visibility';
import { inMemoryKinshipGraph } from '../testing';
import { firstWithoutTie } from './tie-between';

// Whom a link hint may still offer (docs/dev/02 §2.4): nobody the viewer already sees tied to the person.

const viewer: Viewer = { id: 'u1', householdId: 'h1' };
const people = ['lena', 'noah', 'mia', 'hans', 'markus'].map((id) => ({ id, displayName: id }));

const link = (fromId: string, toId: string, key: string, status = 'current'): KinshipLinkRow => ({
	fromId,
	toId,
	key,
	status
});
const among = (...rows: KinshipLinkRow[]) => inMemoryKinshipGraph(kinshipGraphOf(people, rows));

describe('firstWithoutTie', () => {
	it('takes the first person while nobody is linked', async () => {
		expect(await firstWithoutTie(among(), viewer, 'lena', ['mia', 'noah'])).toBe('mia');
	});

	it.each([
		['a friendship', link('lena', 'mia', 'friend')],
		['a link stored the other way round', link('mia', 'lena', 'friend')],
		['a parent', link('mia', 'lena', 'parent_child')],
		['a type of the household’s own', link('lena', 'mia', 'godmother')],
		['an ended friendship', link('lena', 'mia', 'friend', 'former')],
		['an ended marriage', link('lena', 'mia', 'spouse', 'former')]
	])('passes over somebody tied by %s', async (_what, row) => {
		expect(await firstWithoutTie(among(row), viewer, 'lena', ['mia', 'noah'])).toBe('noah');
		expect(await firstWithoutTie(among(row), viewer, 'lena', ['mia'])).toBeNull();
	});

	it('passes over siblings through a shared parent and a grandparent, from either side', async () => {
		const family = among(
			link('markus', 'lena', 'parent_child'),
			link('markus', 'noah', 'parent_child'),
			link('hans', 'markus', 'parent_child')
		);
		expect(await firstWithoutTie(family, viewer, 'lena', ['noah', 'hans', 'mia'])).toBe('mia');
		expect(await firstWithoutTie(family, viewer, 'hans', ['lena'])).toBeNull();
	});

	it('passes over an in-law', async () => {
		const family = among(link('hans', 'markus', 'parent_child'), link('markus', 'mia', 'spouse'));
		expect(await firstWithoutTie(family, viewer, 'mia', ['hans'])).toBeNull();
	});

	it('is not put off by a link one of them has to somebody else', async () => {
		const linked = among(link('lena', 'noah', 'friend'), link('mia', 'noah', 'friend'));
		expect(await firstWithoutTie(linked, viewer, 'lena', ['mia'])).toBe('mia');
	});

	it('answers nobody for nobody, without reading the household', async () => {
		const unread = {
			loadKinshipGraphVisibleTo: async () => {
				throw new Error('read for nobody');
			}
		};
		expect(await firstWithoutTie(unread, viewer, 'lena', [])).toBeNull();
	});
});

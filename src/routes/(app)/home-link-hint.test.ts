import { describe, expect, it } from 'bun:test';
import { inMemoryKinshipGraph } from '#lib/server/domain/testing/index.js';
import { linkSuggestionAmong } from './home-link-hint';
import { peopleNamedBy } from './home-view';

// The hint's address is asked again on every load, so a pair linked since is dropped (docs/dev/02 §2.22.1).

const params = (query: string) => new URLSearchParams(query);
const onList = [
	{ id: 'anna', displayName: 'Anna' },
	{ id: 'ben', displayName: 'Ben' }
];

describe('linkSuggestionAmong', () => {
	const viewer = { id: 'u1', householdId: 'h1' };
	const suggested = (query: string, storedPairs: { a: string; b: string }[] = []) =>
		linkSuggestionAmong(
			inMemoryKinshipGraph({ storedPairs }),
			viewer,
			peopleNamedBy(params(query)),
			onList
		);

	it('offers to link the pair when the viewer may act on both', async () => {
		expect(await suggested('link=anna,ben')).toEqual({
			a: { id: 'anna', name: 'Anna' },
			b: { id: 'ben', name: 'Ben' }
		});
	});

	it('drops the hint once the pair is linked, whichever way round', async () => {
		expect(await suggested('link=anna,ben', [{ a: 'anna', b: 'ben' }])).toBeNull();
		expect(await suggested('link=anna,ben', [{ a: 'ben', b: 'anna' }])).toBeNull();
	});

	it('drops the hint silently when either one is out of sight or archived', async () => {
		expect(await suggested('link=anna,cleo')).toBeNull();
		expect(await suggested('link=cleo,ben')).toBeNull();
	});

	it('offers nothing for half a pair', async () => {
		expect(await suggested('link=anna')).toBeNull();
	});
});

import { describe, expect, it } from 'bun:test';
import { parseProposePairs, proposeHref } from './propose';

const proposeOf = (href: string) => new URL(href, 'http://x').searchParams.get('propose');

describe('the propose pairs', () => {
	it('comes back to the relationships card naming the new pair', () => {
		expect(proposeHref('anna', ['bert'])).toBe(
			'/contacts/anna?propose=anna:bert#section-relationships'
		);
	});

	it('reads back the pair it wrote', () => {
		expect(parseProposePairs(proposeOf(proposeHref('anna', ['bert'])))).toEqual([
			{ a: 'anna', b: 'bert' }
		]);
	});

	it('names every pair of a batch, and reads them back in order', () => {
		const href = proposeHref('lio', ['anna', 'bert']);
		expect(href).toBe('/contacts/lio?propose=lio:anna,lio:bert#section-relationships');
		expect(parseProposePairs(proposeOf(href))).toEqual([
			{ a: 'lio', b: 'anna' },
			{ a: 'lio', b: 'bert' }
		]);
	});

	it('reads nothing from a missing or half pair, and keeps the whole ones beside it', () => {
		expect(parseProposePairs(null)).toEqual([]);
		expect(parseProposePairs('anna')).toEqual([]);
		expect(parseProposePairs(':bert')).toEqual([]);
		expect(parseProposePairs('anna:,anna:bert')).toEqual([{ a: 'anna', b: 'bert' }]);
	});
});

import { describe, expect, it } from 'bun:test';
import { readProductCode } from './product-code';

const takes = (code: string) => ({ ok: true, code }) as const;
const refuses = (reason: 'empty' | 'shape' | 'checkDigit') => ({ ok: false, reason }) as const;

describe('readProductCode', () => {
	it('takes an EAN-13', () => {
		expect(readProductCode('4002051741938')).toEqual(takes('4002051741938'));
	});

	it('ignores spaces and hyphens', () => {
		expect(readProductCode(' 4 002051 741938 ')).toEqual(takes('4002051741938'));
		expect(readProductCode('978-3-551-55167-2')).toEqual(takes('9783551551672'));
	});

	it('takes an EAN-8', () => {
		expect(readProductCode('96385074')).toEqual(takes('96385074'));
	});

	it('stores a UPC-A as 13 digits', () => {
		expect(readProductCode('746775036744')).toEqual(takes('0746775036744'));
		expect(readProductCode('0746775036744')).toEqual(takes('0746775036744'));
	});

	it('takes a check digit of 0', () => {
		expect(readProductCode('4002051741990')).toEqual(takes('4002051741990'));
	});

	it('refuses a wrong check digit', () => {
		expect(readProductCode('4002051741939')).toEqual(refuses('checkDigit'));
		expect(readProductCode('96385075')).toEqual(refuses('checkDigit'));
	});

	it('refuses what is no code', () => {
		expect(readProductCode('12345')).toEqual(refuses('shape'));
		expect(readProductCode('123456789')).toEqual(refuses('shape'));
		expect(readProductCode('3551551677')).toEqual(refuses('shape'));
		expect(readProductCode('12345678901')).toEqual(refuses('shape'));
		expect(readProductCode('40020517419381')).toEqual(refuses('shape'));
		expect(readProductCode('ABC4002051741938')).toEqual(refuses('shape'));
		expect(readProductCode('4002051 74193x')).toEqual(refuses('shape'));
	});

	it('reads nothing as empty', () => {
		for (const raw of ['', '   ', null, undefined, ' - ']) {
			expect(readProductCode(raw)).toEqual(refuses('empty'));
		}
	});
});

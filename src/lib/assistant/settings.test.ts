import { describe, expect, it } from 'bun:test';
import { maskedKey } from './settings';

describe('maskedKey', () => {
	it('shows four characters at each end of a long key', () => {
		expect(maskedKey('sk-or-v1-0123456789abcdef0123456789abcdef')).toBe('sk-o••••cdef');
	});

	it('shows at most an eighth of the key at each end', () => {
		expect(maskedKey('abcdefghijklmnop')).toBe('ab••••op');
		expect(maskedKey('abcdefgh')).toBe('a••••h');
	});

	it('shows nothing of a short key', () => {
		expect(maskedKey('sk-1')).toBe('••••');
		expect(maskedKey('abcdefg')).toBe('••••');
	});
});

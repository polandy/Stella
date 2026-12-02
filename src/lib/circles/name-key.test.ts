import { describe, expect, it } from 'bun:test';
import { circleNameKey } from './name-key';

describe('circleNameKey', () => {
	it('ignores the capitalisation somebody typed', () => {
		expect(circleNameKey('Ski Course')).toBe(circleNameKey('ski course'));
	});

	it('ignores padding around the name', () => {
		expect(circleNameKey('  Klasse 5b  ')).toBe(circleNameKey('Klasse 5b'));
	});

	it('keeps two different circles apart', () => {
		expect(circleNameKey('Klasse 5b')).not.toBe(circleNameKey('Klasse 3a'));
	});
});

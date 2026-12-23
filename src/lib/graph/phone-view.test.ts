import { describe, expect, it } from 'bun:test';
import { elbowPath, roleLines, ROLE_CHARS, showsTree } from './phone-view';

const phone = { phone: true, full: false, pathTo: null, centreIsPerson: true };

describe('showsTree', () => {
	it('a phone without full and path shows the tree', () => {
		expect(showsTree(phone)).toBe(true);
	});

	it('full=1 shows the explorer', () => {
		expect(showsTree({ ...phone, full: true })).toBe(false);
	});

	it('a path shows the explorer', () => {
		expect(showsTree({ ...phone, pathTo: 'them' })).toBe(false);
	});

	it('a circle as centre shows the explorer', () => {
		expect(showsTree({ ...phone, centreIsPerson: false })).toBe(false);
	});

	it('a desktop shows the explorer', () => {
		expect(showsTree({ ...phone, phone: false })).toBe(false);
	});
});

describe('roleLines', () => {
	it('keeps a short role on one line', () => {
		expect(roleLines('Mother')).toEqual(['Mother']);
	});

	it('puts a former mark on a line of its own', () => {
		expect(roleLines('Wife · former')).toEqual(['Wife', '· former']);
	});

	it('breaks a long hyphenated role after its first hyphen', () => {
		expect(roleLines('Mother-in-law')).toEqual(['Mother-', 'in-law']);
	});

	it('leaves a long word without a break whole', () => {
		expect('Schwiegermutter'.length).toBeGreaterThan(ROLE_CHARS);
		expect(roleLines('Schwiegermutter')).toEqual(['Schwiegermutter']);
	});

	it('says nothing for no role', () => {
		expect(roleLines('')).toEqual([]);
	});
});

describe('elbowPath', () => {
	it('drops from the parent, turns below its texts and ends on the child', () => {
		expect(elbowPath({ x: 80, y: 40 }, { x: 160, y: 144 })).toBe('M80 40V114H160V144');
	});

	it('turns just above a child several lines down', () => {
		expect(elbowPath({ x: 80, y: 40 }, { x: 80, y: 248 })).toBe('M80 40V218H80V248');
	});
});

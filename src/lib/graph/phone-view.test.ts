import { describe, expect, it } from 'bun:test';
import { LINE_HEIGHT } from './phone-tree';
import { elbowPath, linkStyle, roleLines, ROLE_CHARS, showsTree } from './phone-view';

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
	const parent = { x: 80, y: 40 };
	const child = { x: 160, y: 40 + LINE_HEIGHT };

	it('starts under one role line, turns above the child and ends on it', () => {
		expect(elbowPath(parent, child, 1)).toBe('M80 103V130H160V156');
	});

	it('starts lower under two role lines, and higher with none', () => {
		expect(elbowPath(parent, child, 2)).toStartWith('M80 118V');
		expect(elbowPath(parent, child, 0)).toStartWith('M80 88V');
	});

	it('leaves a visible drop from the parent before it turns, under up to two role lines', () => {
		for (const lines of [0, 1, 2]) {
			const [, start, turn] = /^M80 (\d+)V(\d+)H/.exec(elbowPath(parent, child, lines)) ?? [];
			expect(Number(turn) - Number(start)).toBeGreaterThanOrEqual(8);
		}
	});

	it('turns just above a child several lines down', () => {
		expect(elbowPath(parent, { x: 80, y: 272 }, 1)).toBe('M80 103V246H80V272');
	});
});

describe('linkStyle', () => {
	it('draws a parent line solid in the family token', () => {
		expect(linkStyle({ kind: 'parent', former: false })).toEqual({
			stroke: 'var(--cat-family)',
			dash: undefined,
			opacity: 1
		});
	});

	it('draws a partner line dashed in the romantic token', () => {
		expect(linkStyle({ kind: 'partner', former: false })).toEqual({
			stroke: 'var(--cat-romantic)',
			dash: '6 4',
			opacity: 1
		});
	});

	it('halves a former line', () => {
		expect(linkStyle({ kind: 'partner', former: true }).opacity).toBe(0.5);
	});
});

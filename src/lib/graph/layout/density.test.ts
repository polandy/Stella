import { describe, expect, it } from 'bun:test';
import {
	DEFAULT_DENSITY,
	DENSITIES,
	NARROW_SCREEN_WIDTH,
	parseDensity,
	spacingFor,
	startingDensity
} from './density';
import { NODE_LABEL_WIDTH } from './legibility';

describe('spacingFor', () => {
	it('sets people further apart the more room the reader asks for', () => {
		const [compact, comfortable, spacious] = DENSITIES.map(spacingFor);

		expect(compact.edgeLength).toBeLessThan(comfortable.edgeLength);
		expect(comfortable.edgeLength).toBeLessThan(spacious.edgeLength);
		expect(compact.repulsion).toBeLessThan(comfortable.repulsion);
		expect(comfortable.repulsion).toBeLessThan(spacious.repulsion);
	});

	it('never sets two people closer than their names are wide, even when compact', () => {
		// Any closer than one edge length and the names under a fan run into each other.
		for (const density of DENSITIES) {
			expect(spacingFor(density).edgeLength).toBeGreaterThan(NODE_LABEL_WIDTH);
		}
	});

	it('leaves a gap between two names side by side at the default', () => {
		expect(spacingFor(DEFAULT_DENSITY).edgeLength).toBeGreaterThanOrEqual(NODE_LABEL_WIDTH + 20);
	});
});

describe('parseDensity', () => {
	it('reads back every density it can be set to', () => {
		for (const density of DENSITIES) expect(parseDensity(density)).toBe(density);
	});

	it('falls back to the default for nothing stored, or for something it does not know', () => {
		expect(DEFAULT_DENSITY).toBe('comfortable');
		expect(parseDensity(null)).toBe(DEFAULT_DENSITY);
		expect(parseDensity('cosy')).toBe(DEFAULT_DENSITY);
		expect(parseDensity('')).toBe(DEFAULT_DENSITY);
	});
});

describe('startingDensity', () => {
	it('starts a phone-wide map spacious and a wider one at the default', () => {
		expect(startingDensity(412)).toBe('spacious');
		expect(startingDensity(NARROW_SCREEN_WIDTH - 1)).toBe('spacious');
		expect(startingDensity(NARROW_SCREEN_WIDTH)).toBe(DEFAULT_DENSITY);
		expect(startingDensity(1440)).toBe(DEFAULT_DENSITY);
	});

	it('lets a stored choice beat the starting density', () => {
		expect(parseDensity('compact', 'spacious')).toBe('compact');
		expect(parseDensity(null, 'spacious')).toBe('spacious');
	});
});

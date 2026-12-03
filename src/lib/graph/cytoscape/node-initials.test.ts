import { describe, expect, it } from 'bun:test';
import { initialsImage } from './node-initials';

const svgOf = (uri: string) => decodeURIComponent(uri.slice(uri.indexOf(',') + 1));

describe('initialsImage', () => {
	it('draws the initials in the given colour', () => {
		const svg = svgOf(initialsImage('ER', '#112233'));
		expect(svg).toContain('>ER</text>');
		expect(svg).toContain('fill="#112233"');
	});

	it('escapes markup in the text', () => {
		expect(svgOf(initialsImage('<&', '#000'))).toContain('>&lt;&amp;</text>');
	});
});

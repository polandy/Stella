import { describe, expect, it } from 'bun:test';
import { compareVersions, parseWhatsNew, readWhatsNew, WhatsNewError } from './parse';

const HEADER = "# What's new\nlanguages: en, de\nsince: 0.1.36\n";
const point = (title: string) => `- **${title}.** One sentence. \`Settings > About\``;
const section = (version: string, body = `### en\n${point('A')}\n### de\n${point('B')}`) =>
	`\n## ${version}\n${body}\n`;

describe('parseWhatsNew', () => {
	it('reads the header and a file without sections', () => {
		expect(parseWhatsNew(HEADER)).toEqual({
			languages: ['en', 'de'],
			since: '0.1.36',
			releases: []
		});
	});

	it('reads points per language and a release without visible news', () => {
		const file = parseWhatsNew(
			HEADER + section('0.1.37') + section('0.1.36', 'nothing visible: server clean-up only')
		);
		expect(file.releases).toEqual([
			{
				version: '0.1.37',
				points: {
					en: [{ title: 'A.', sentence: 'One sentence.', place: 'Settings > About' }],
					de: [{ title: 'B.', sentence: 'One sentence.', place: 'Settings > About' }]
				}
			},
			{ version: '0.1.36', points: {} }
		]);
	});

	const block = (en: string, de = point('B')) => `### en\n${en}\n### de\n${de}`;
	const five = Array.from({ length: 5 }, () => point('A')).join('\n');
	const long = (length: number) => `- **A.** ${'x'.repeat(length - 3)} \`everywhere\``;

	it('accepts five points and exactly 160 characters before the place', () => {
		expect(() => parseWhatsNew(HEADER + section('0.1.36', block(five, five)))).not.toThrow();
		expect(() => parseWhatsNew(HEADER + section('0.1.36', block(long(160))))).not.toThrow();
	});

	it.each([
		['a missing title line', 'languages: en\nsince: 0.1.36\n', 'line 1: expected "# What\'s new"'],
		['a missing languages line', "# What's new\nsince: 0.1.36\n", 'line 2: expected "languages: '],
		['a bad since', "# What's new\nlanguages: en\nsince: soon\n", 'line 3: expected "since: '],
		['a bad heading', HEADER + '\n## next\n', 'line 5: "## next" is not a `## <version>` heading'],
		['text before a section', HEADER + 'hello\n', 'line 4: "hello" belongs to no section'],
		[
			'an empty section',
			HEADER + section('0.1.36', ''),
			'0.1.36: neither points nor "nothing visible'
		],
		[
			'news beside "nothing visible"',
			HEADER + section('0.1.36', `nothing visible: x\n${block(point('A'))}`),
			'0.1.36: "nothing visible" stands alone'
		],
		[
			'a missing language',
			HEADER + section('0.1.36', `### en\n${point('A')}`),
			'0.1.36: no `### de` block'
		],
		[
			'an unknown language',
			HEADER + section('0.1.36', `${block(point('A'))}\n### fr\n${point('C')}`),
			'"### fr" is not a language of this file'
		],
		[
			'a language twice',
			HEADER + section('0.1.36', `${block(point('A'))}\n### en\n${point('C')}`),
			'"### en" appears twice'
		],
		[
			'unequal point counts',
			HEADER + section('0.1.36', block(`${point('A')}\n${point('C')}`)),
			'0.1.36: the languages have different numbers of points (en 2, de 1)'
		],
		[
			'six points',
			HEADER + section('0.1.36', block(`${five}\n${point('A')}`, `${five}\n${point('A')}`)),
			'1 to 5 points, got 6'
		],
		['an empty block', HEADER + section('0.1.36', '### en\n### de'), '1 to 5 points, got 0'],
		[
			'161 characters',
			HEADER + section('0.1.36', block(long(161))),
			'161 characters before the place, at most 160'
		],
		[
			'a point without a place',
			HEADER + section('0.1.36', block('- **A.** Text.')),
			'is not a point'
		],
		[
			'a point without bold',
			HEADER + section('0.1.36', block('- A. Text. `everywhere`')),
			'is not a point'
		],
		[
			'a link',
			HEADER + section('0.1.36', block('- **A.** See https://x.test now. `everywhere`')),
			'no links'
		],
		[
			'an issue number',
			HEADER + section('0.1.36', block('- **A.** Fixes #12 now. `everywhere`')),
			'no issue numbers'
		],
		[
			'other Markdown',
			HEADER + section('0.1.36', block('- **A.** Very *new*. `everywhere`')),
			'no other Markdown'
		],
		[
			'a place joined wrongly',
			HEADER + section('0.1.36', block('- **A.** Text. `Settings>About`')),
			'joined by " > "'
		]
	])('rejects %s', (_, text, message) => {
		expect(() => parseWhatsNew(text)).toThrow(WhatsNewError);
		expect(() => parseWhatsNew(text)).toThrow(message);
	});
});

describe('readWhatsNew', () => {
	it('reads a good file and answers null for one it cannot read', () => {
		expect(readWhatsNew(HEADER)?.since).toBe('0.1.36');
		expect(readWhatsNew('# something else')).toBeNull();
	});
});

describe('compareVersions', () => {
	it('compares numbers, not text', () => {
		expect(compareVersions('0.1.10', '0.1.9')).toBeGreaterThan(0);
		expect(compareVersions('0.2.0', '0.10.0')).toBeLessThan(0);
		expect(compareVersions('1.0.0', '0.9.9')).toBeGreaterThan(0);
		expect(compareVersions('0.1.9', '0.1.9')).toBe(0);
	});
});

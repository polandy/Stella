import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import commentStyle from './comment-style.js';
import magicStrings from './magic-strings.js';
import typeAssertions from './type-assertions.js';
import unknownSignatures from './unknown-signatures.js';
import config from '../eslint.config.js';

// Every custom lint message states the fix and where the rule is documented (docs/dev/lint-rules.md).

const DOC = 'docs/dev/lint-rules.md';
const slug = (heading: string) =>
	heading
		.toLowerCase()
		.replace(/[^a-z0-9 -]/g, '')
		.replace(/ /g, '-');
const anchors = new Set(
	[...readFileSync(DOC, 'utf8').matchAll(/^## (.+)$/gm)].map((match) => slug(match[1]))
);

interface Item {
	message?: string;
}
type Options = { patterns?: Item[]; paths?: Item[] } | Item;

function configMessages(): string[] {
	const found: string[] = [];
	for (const block of config as unknown as { rules?: Record<string, unknown> }[]) {
		for (const [rule, setting] of Object.entries(block.rules ?? {})) {
			if (!rule.endsWith('no-restricted-syntax') && !rule.endsWith('no-restricted-imports'))
				continue;
			if (!Array.isArray(setting)) continue;
			for (const option of setting.slice(1) as Options[]) {
				const items =
					'patterns' in option || 'paths' in option
						? [...(option.patterns ?? []), ...(option.paths ?? [])]
						: [option as Item];
				for (const item of items) if (item.message) found.push(item.message);
			}
		}
	}
	return found;
}

const all = [
	...configMessages(),
	...Object.values(commentStyle.rules['comment-style'].meta?.messages ?? {}),
	...Object.values(magicStrings.rules['magic-strings'].meta?.messages ?? {}),
	...Object.values(unknownSignatures.rules).flatMap((rule) =>
		Object.values(rule.meta?.messages ?? {})
	),
	...Object.values(typeAssertions.rules).flatMap((rule) => Object.values(rule.meta?.messages ?? {}))
] as string[];

describe('custom lint messages', () => {
	test('the config and the local rule yield messages', () => {
		expect(all.length).toBeGreaterThanOrEqual(11);
	});

	test.each([...new Set(all)])('%s', (message) => {
		expect(message).toMatch(/\b[Uu]se\b.+\binstead\b/);
		const anchor = message.match(/docs\/dev\/lint-rules\.md#([a-z0-9-]+)/)?.[1];
		expect(anchor).toBeDefined();
		expect(anchors.has(anchor ?? '')).toBe(true);
		expect(message).not.toContain('\n');
	});
});

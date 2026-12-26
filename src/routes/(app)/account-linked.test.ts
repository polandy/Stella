import { describe, expect, it } from 'bun:test';
import { ACCOUNT_LINKED_COOKIE, takeAccountLinked } from './account-linked';

/** A `document.cookie`: reading lists what is set, writing sets or, with `Max-Age=0`, drops one. */
function fakeDocument(initial: Record<string, string>) {
	const jar = new Map(Object.entries(initial));
	return {
		get cookie() {
			return [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
		},
		set cookie(line: string) {
			const [pair = '', ...attributes] = line.split('; ');
			const [name = '', value = ''] = pair.split('=');
			if (attributes.includes('Max-Age=0') && attributes.includes('Path=/')) jar.delete(name);
			else jar.set(name, value);
		}
	};
}

describe('takeAccountLinked', () => {
	it('is true once, then never again, and leaves the other cookies', () => {
		const page = fakeDocument({ a: '1', [ACCOUNT_LINKED_COOKIE]: '1', b: '2' });
		expect(takeAccountLinked(page)).toBe(true);
		expect(page.cookie).toBe('a=1; b=2');
		expect(takeAccountLinked(page)).toBe(false);
	});

	it('is false without the cookie, or for one that only ends in its name', () => {
		expect(takeAccountLinked(fakeDocument({}))).toBe(false);
		const other = `x${ACCOUNT_LINKED_COOKIE}`;
		const page = fakeDocument({ [other]: '1' });
		expect(takeAccountLinked(page)).toBe(false);
		expect(page.cookie).toBe(`${other}=1`);
	});
});

import { describe, expect, it } from 'bun:test';
import { QUICK_IDEA_TITLE_MAX, readQuickIdea } from './quick-idea';

const formOf = (fields: Record<string, string>) => {
	const form = new FormData();
	for (const [key, value] of Object.entries(fields)) form.set(key, value);
	return form;
};

describe('readQuickIdea', () => {
	it('a title is trimmed', () => {
		expect(readQuickIdea(formOf({ contactId: 'anna', title: '  Scarf \n' }))).toEqual({
			ok: true,
			contactId: 'anna',
			title: 'Scarf'
		});
	});

	it('an empty title is refused as title', () => {
		expect(readQuickIdea(formOf({ contactId: 'anna', title: '' }))).toEqual({
			ok: false,
			error: 'title'
		});
		expect(readQuickIdea(formOf({ contactId: 'anna' }))).toEqual({ ok: false, error: 'title' });
	});

	it('only spaces are refused as title', () => {
		expect(readQuickIdea(formOf({ contactId: 'anna', title: '   ' }))).toEqual({
			ok: false,
			error: 'title'
		});
	});

	it('a missing person is refused as person', () => {
		expect(readQuickIdea(formOf({ title: 'Scarf' }))).toEqual({ ok: false, error: 'person' });
		expect(readQuickIdea(formOf({ contactId: '', title: 'Scarf' }))).toEqual({
			ok: false,
			error: 'person'
		});
	});

	it('a title longer than allowed is refused as title, the longest allowed one passes', () => {
		const longest = 'a'.repeat(QUICK_IDEA_TITLE_MAX);
		expect(readQuickIdea(formOf({ contactId: 'anna', title: longest + 'a' }))).toEqual({
			ok: false,
			error: 'title'
		});
		expect(readQuickIdea(formOf({ contactId: 'anna', title: ` ${longest} ` }))).toEqual({
			ok: true,
			contactId: 'anna',
			title: longest
		});
	});
});

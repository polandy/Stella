import { describe, expect, it } from 'bun:test';
import type { JsonCommand } from '../commands/commands';
import { EditFirst } from './edit-first';

const moment = (id: string): JsonCommand => ({
	id,
	type: 'moment.capture',
	payload: { body: id, entryDate: '2026-09-27', visibility: 'shared', newPeople: [] },
	issuedAt: 1
});
const batch = [moment('a'), moment('b')];
const ids = (commands: JsonCommand[]) => commands.map(({ id }) => id);

/** An *Edit* on `id` whose change to the list ends when `end` is called. */
function pressEdit(first: EditFirst, id: string) {
	let end!: () => void;
	const written = new Promise<void>((resolve) => (end = resolve));
	let isUnposted!: () => boolean;
	const opened = first.open(id, async (asked) => {
		isUnposted = asked;
		await written;
		return true;
	});
	return { isUnposted, end, opened };
}

describe('EditFirst', () => {
	it('leaves an item out of the send that took it just before its Edit', async () => {
		const first = new EditFirst();
		first.took(batch);
		const edit = pressEdit(first, 'a');
		expect(edit.isUnposted()).toBe(true);
		expect(ids(first.toPost(batch))).toEqual(['b']);
		expect(edit.isUnposted()).toBe(true);
		edit.end();
		expect(await edit.opened).toBe(true);
	});

	it('leaves out an item whose Edit was pressed before the send took it', () => {
		const first = new EditFirst();
		const edit = pressEdit(first, 'a');
		expect(edit.isUnposted()).toBe(false);
		first.took(batch);
		expect(edit.isUnposted()).toBe(true);
		expect(ids(first.toPost(batch))).toEqual(['b']);
	});

	it('does not give back what is posted', () => {
		const first = new EditFirst();
		first.took(batch);
		expect(ids(first.toPost(batch))).toEqual(['a', 'b']);
		expect(pressEdit(first, 'a').isUnposted()).toBe(false);
	});

	it('forgets the item once its Edit is through', async () => {
		const first = new EditFirst();
		first.took(batch);
		await first.open('a', () => Promise.resolve(true));
		expect(first.isUnposted('a')).toBe(false);
	});

	it('leaves an item whose Edit failed to the next round', async () => {
		const first = new EditFirst();
		first.took(batch);
		const failing = first.open('a', () => Promise.reject(new Error('blocked')));
		expect(ids(first.toPost(batch))).toEqual(['b']);
		await expect(failing).rejects.toThrow('blocked');
		expect(first.isUnposted('a')).toBe(true);
		expect(ids(first.toPost([moment('a')]))).toEqual(['a']);
		expect(first.isUnposted('a')).toBe(false);
	});
});

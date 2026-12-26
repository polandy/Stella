import { describe, expect, it } from 'bun:test';
import { editedFields } from './edited-fields';

const text = (value: string) => ({ isConnected: true, type: 'textarea', value });

describe('what is typed and not saved', () => {
	it('is nothing on a page nobody typed on', () => {
		expect(editedFields().any()).toBe(false);
	});

	it('is nothing while a field entered holds what it held, prefilled or empty', () => {
		const fields = editedFields();
		fields.entered(text(''));
		fields.entered(text('prefilled'));
		expect(fields.any()).toBe(false);
	});

	it('is a field that changed since it was first entered, however often it was entered', () => {
		const fields = editedFields();
		const note = text('');
		fields.entered(note);
		note.value = 'fed the ducks';
		fields.entered(note);
		expect(fields.any()).toBe(true);
	});

	it('counts a prefilled field that was emptied', () => {
		const fields = editedFields();
		const note = text('prefilled');
		fields.entered(note);
		note.value = '';
		expect(fields.any()).toBe(true);
	});

	it('counts a tick box by its tick', () => {
		const fields = editedFields();
		const box = { isConnected: true, type: 'checkbox', value: 'on', checked: false };
		fields.entered(box);
		expect(fields.any()).toBe(false);
		box.checked = true;
		expect(fields.any()).toBe(true);
	});

	it('is nothing again once the form is cleared or gone', () => {
		const fields = editedFields();
		const composer = text('');
		const note = text('');
		fields.entered(composer);
		fields.entered(note);
		composer.value = 'a';
		note.value = 'b';
		composer.value = '';
		note.isConnected = false;
		expect(fields.any()).toBe(false);
	});
});

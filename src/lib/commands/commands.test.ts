import { describe, expect, it } from 'bun:test';
import {
	COMMAND_TYPES,
	isCommandType,
	isQueueable,
	kindOf,
	mayWait,
	photoCommandFor
} from './commands';
import { COMMAND_PAYLOAD_SCHEMAS } from './payloads';

// The kind decides whether a device may hold a command back while Stella is out of reach, so the table is the whole rule.

describe('the command vocabulary', () => {
	it('names capturing a moment as an addition', () => {
		expect(kindOf('moment.capture')).toBe('add');
	});

	it('lets a device queue only additions', () => {
		for (const type of COMMAND_TYPES) {
			expect(isQueueable(type)).toBe(kindOf(type) === 'add');
		}
		expect(isQueueable('moment.capture')).toBe(true);
	});

	it('lets a birthday wait only when it names the birthday it was typed over, which Stella checks', () => {
		const set = { contactId: 'lea', date: '--03-14', estimate: '1992' };
		expect(mayWait({ type: 'contact.setBirthday', payload: set })).toBe(false);
		expect(
			mayWait({
				type: 'contact.setBirthday',
				payload: { ...set, was: { date: null, estimate: null } }
			})
		).toBe(true);
		expect(
			mayWait({ type: 'contact.setBirthday', payload: { contactId: 'lea', muted: true } })
		).toBe(false);
		expect(mayWait({ type: 'date.remove', payload: { contactId: 'lea', dateId: 'd1' } })).toBe(
			false
		);
		expect(
			mayWait({
				type: 'date.add',
				payload: {
					contactId: 'lea',
					kind: 'anniversary',
					label: null,
					date: '--06-12',
					recursYearly: true,
					remind: true
				}
			})
		).toBe(true);
	});

	it('names writing on the journal page, a field, a date and a gallery upload as additions', () => {
		for (const type of [
			'journal.write',
			'field.add',
			'date.add',
			'gallery.add',
			'gallery.photo',
			'circleGallery.add',
			'circleGallery.photo'
		] as const) {
			expect(kindOf(type)).toBe('add');
		}
	});

	it('names linking several people in one go as one addition, kept like a single link', () => {
		expect(isCommandType('relationship.addMany')).toBe(true);
		expect(kindOf('relationship.addMany')).toBe('add');
		expect(isQueueable('relationship.addMany')).toBe(true);
		expect(photoCommandFor('relationship.addMany')).toBeNull();
	});

	it('lets a gift idea wait on a device, but not a change to one somebody may have seen', () => {
		expect(kindOf('gift.add')).toBe('add');
		expect(isQueueable('gift.add')).toBe(true);
		expect(isQueueable('giftGroup.add')).toBe(true);
		expect(kindOf('gift.edit')).toBe('change');
		expect(kindOf('gift.markGiven')).toBe('change');
		expect(kindOf('gift.remove')).toBe('remove');
		expect(kindOf('gift.answerWhen')).toBe('change');
		expect(kindOf('gift.markBought')).toBe('change');
		expect(kindOf('gift.assign')).toBe('change');
		expect(kindOf('gift.move')).toBe('change');
		expect(kindOf('giftGroup.removeOpen')).toBe('remove');
		expect(isQueueable('stock.add')).toBe(true);
		expect(kindOf('stock.edit')).toBe('change');
		expect(kindOf('stock.remove')).toBe('remove');
		expect(kindOf('stock.assign')).toBe('change');
		for (const type of [
			'gift.edit',
			'gift.markGiven',
			'gift.markBought',
			'gift.assign',
			'gift.move',
			'gift.answerWhen',
			'gift.remove',
			'giftGroup.addRecipients',
			'giftGroup.edit',
			'giftGroup.assignGiver',
			'giftGroup.markBought',
			'giftGroup.dissolve',
			'giftGroup.detach',
			'giftGroup.removeOpen',
			'stock.edit',
			'stock.remove',
			'stock.assign'
		] as const) {
			expect(isQueueable(type)).toBe(false);
		}
	});

	it('keeps a stock picture on the device, but changes or removes one only with Stella in reach', () => {
		expect([kindOf('stock.photo'), isQueueable('stock.photo')]).toEqual(['add', true]);
		expect([kindOf('stock.pictureFor'), isQueueable('stock.pictureFor')]).toEqual([
			'change',
			false
		]);
		expect([kindOf('stock.photoRemove'), isQueueable('stock.photoRemove')]).toEqual([
			'remove',
			false
		]);
	});

	it('lets a to-do be noted and ticked on a device, but nothing else done to it', () => {
		expect(isQueueable('todo.add')).toBe(true);
		expect(isQueueable('todo.tick')).toBe(true);
		for (const type of ['todo.edit', 'todo.untick', 'todo.remove'] as const) {
			expect(isQueueable(type)).toBe(false);
		}
	});

	it('lets an outing idea be noted, booked and ticked on a device, but nothing else done to it', () => {
		for (const type of ['plan.add', 'plan.book', 'plan.done'] as const) {
			expect(isQueueable(type)).toBe(true);
		}
		for (const type of [
			'plan.edit',
			'plan.unbook',
			'plan.reopen',
			'plan.answerWhen',
			'plan.again',
			'plan.remove'
		] as const) {
			expect(isQueueable(type)).toBe(false);
		}
	});

	it('changes a name, a job, a death, a field and an address only while Stella is in reach', () => {
		for (const type of [
			'contact.editName',
			'contact.setJob',
			'contact.setDeath',
			'field.edit',
			'home.changeLine'
		] as const) {
			expect([type, kindOf(type), isQueueable(type)]).toEqual([type, 'change', false]);
		}
		expect([kindOf('field.remove'), isQueueable('field.remove')]).toEqual(['remove', false]);
	});

	it('removes a note and a yearly date only while Stella is in reach', () => {
		for (const type of ['note.remove', 'date.remove'] as const)
			expect([type, kindOf(type), isQueueable(type)]).toEqual([type, 'remove', false]);
	});

	it('changes a moment, a note, a description, a gender and a circle only while Stella is in reach', () => {
		for (const type of [
			'journal.edit',
			'note.edit',
			'contact.describe',
			'contact.setGender',
			'circle.create',
			'circle.rename',
			'circle.setRole'
		] as const)
			expect([type, kindOf(type), isQueueable(type)]).toEqual([type, 'change', false]);
		expect([kindOf('journal.remove'), isQueueable('journal.remove')]).toEqual(['remove', false]);
	});

	it('changes or ends a link, a membership or a tag only while Stella is in reach', () => {
		expect([kindOf('relationship.edit'), isQueueable('relationship.edit')]).toEqual([
			'change',
			false
		]);
		for (const type of ['relationship.remove', 'circle.leave', 'tag.remove'] as const)
			expect([type, kindOf(type), isQueueable(type)]).toEqual([type, 'remove', false]);
	});

	it('recognises its own types and nothing else', () => {
		expect(isCommandType('moment.capture')).toBe(true);
		expect(isCommandType('contact.delete')).toBe(false);
		expect(isCommandType('toString')).toBe(false);
		expect(isCommandType(42)).toBe(false);
	});
});

describe('photoCommandFor', () => {
	it('sends a photo kept with a journal entry — a moment or a page entry — onto that entry', () => {
		expect(photoCommandFor('moment.capture')).toBe('moment.photo');
		expect(photoCommandFor('journal.write')).toBe('moment.photo');
	});

	it('sends a photo kept for a gallery into that person’s gallery', () => {
		expect(photoCommandFor('gallery.add')).toBe('gallery.photo');
	});

	it('sends a photo kept for a circle into that circle’s photos', () => {
		expect(photoCommandFor('circleGallery.add')).toBe('circleGallery.photo');
	});

	it('sends a photo kept for a stock item, new or already there, onto that item', () => {
		expect(photoCommandFor('stock.add')).toBe('stock.photo');
		expect(photoCommandFor('stock.pictureFor')).toBe('stock.photo');
		expect(photoCommandFor('stock.photoRemove')).toBeNull();
		expect(photoCommandFor('stock.edit')).toBeNull();
	});

	it('names no photo command for what cannot carry photos', () => {
		expect(photoCommandFor('note.add')).toBeNull();
		expect(photoCommandFor('contact.add')).toBeNull();
	});
});

describe('the payload schemas', () => {
	// A command Stella names but cannot read, or reads but does not name, is a step forgotten.
	it('read exactly the commands the vocabulary names', () => {
		expect(Object.keys(COMMAND_PAYLOAD_SCHEMAS).toSorted()).toEqual(COMMAND_TYPES.toSorted());
	});
});

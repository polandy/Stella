import { describe, expect, it } from 'bun:test';
import { HOUSEHOLD_GIVER } from '#lib/gifts/gifts.js';
import { giftGroupAddCommand, giftGroupPayload, groupNotedOf } from './gift-group-command';

const formOf = (fields: Record<string, string>) => {
	const data = new FormData();
	for (const [key, value] of Object.entries(fields)) data.set(key, value);
	return data;
};
const RECIPIENTS = JSON.stringify([{ contactId: 'mia' }, { contactId: 'noah', birthYear: '2022' }]);

describe('giftGroupPayload', () => {
	it('reads the title, the shared when, its occasion and everyone chosen', () => {
		const payload = giftGroupPayload(
			formOf({
				title: ' Puzzle ',
				note: 'Ravensburger',
				whenKind: 'at_age',
				whenAge: '5',
				visibility: 'surprise',
				recipients: RECIPIENTS
			})
		);
		expect(payload).toEqual({
			title: 'Puzzle',
			note: 'Ravensburger',
			url: null,
			occasion: 'birthday',
			visibility: 'shared',
			hiddenFromRecipients: true,
			when: { kind: 'at_age', age: 5 },
			recipients: [{ contactId: 'mia' }, { contactId: 'noah', birthYear: '2022' }],
			giver: null,
			coGivers: []
		});
	});

	it('reads no when as now, and a private idea as kept from nobody', () => {
		const payload = giftGroupPayload(
			formOf({ title: 'Book', visibility: 'private', recipients: RECIPIENTS })
		);
		expect(payload).toMatchObject({
			when: null,
			visibility: 'private',
			hiddenFromRecipients: false
		});
	});

	it('is none without a title, without anyone, or with a broken field', () => {
		expect(giftGroupPayload(formOf({ recipients: RECIPIENTS }))).toBeNull();
		expect(giftGroupPayload(formOf({ title: 'Book', recipients: '[]' }))).toBeNull();
		expect(giftGroupPayload(formOf({ title: 'Book', recipients: '{' }))).toBeNull();
		expect(
			giftGroupPayload(
				formOf({ title: 'Book', whenKind: 'at_age', whenAge: '0', recipients: RECIPIENTS })
			)
		).toBeNull();
	});
});

describe('giftGroupAddCommand', () => {
	it('wraps the payload as the command the outbox keeps', () => {
		const command = giftGroupAddCommand(formOf({ title: 'Book', recipients: RECIPIENTS }), 'c1');
		expect(command).toMatchObject({ id: 'c1', type: 'giftGroup.add' });
		expect(giftGroupAddCommand(formOf({}), 'c1')).toBeNull();
	});
});

describe('groupNotedOf', () => {
	it('reads how many got it and who was left out', () => {
		const result = {
			groupId: 'g',
			giftIds: ['a', 'b'],
			skipped: [{ contactId: 'emma', problem: 'gone' }]
		};
		expect(groupNotedOf(result)).toEqual({ noted: 2, skipped: ['emma'] });
	});

	it('fails loud on an answer that is not one', () => {
		expect(() => groupNotedOf({ groupId: 'g' })).toThrow();
	});
});

describe('who gives it', () => {
	const fields = { title: 'Book', recipients: RECIPIENTS };

	it('carries every giver the field posted, in the order named', () => {
		const data = formOf(fields);
		data.append('giver', 'emma');
		data.append('giver', HOUSEHOLD_GIVER);
		const command = giftGroupAddCommand(data, 'c1');
		expect(command?.payload.giver).toEqual({ contactId: 'emma' });
		expect(command?.payload.coGivers).toEqual([{ household: true }]);
	});

	it('names nobody where the field was left alone', () => {
		expect(giftGroupPayload(formOf(fields))).toMatchObject({ giver: null, coGivers: [] });
	});
});

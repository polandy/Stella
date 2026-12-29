import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import { phrase } from '#lib/i18n/phrase.js';
import type { CommandHandlers } from '#lib/server/domain/commands/dispatch.js';
import {
	editGift,
	GiftGoneError,
	InvalidGiftError,
	NO_GIVER,
	type GiftDeps
} from '#lib/server/domain/gifts/gifts.js';
import { fakeGifts } from '#lib/server/domain/gifts/gifts.fixture.js';
import { fakeKinship, fakeOwnPeople } from '#lib/server/domain/shared/idea-on-person.fixture.js';
import { commandDepsWith } from '#lib/server/domain/testing/index.js';
import { answerOf, formOf, routeEvent, type FakeServices } from '#lib/server/testing/index.js';
import { giftActions as actions } from './gifts';

// Removing a gift is held for the undo window; a 404 counts as removed (docs/dev/02 §2.23), any other refusal brings the row back.

const t = createTranslator('en');

describe('assignStock from a person’s card', () => {
	const assign = (services: FakeServices) => {
		const form = formOf({ stockItemId: 's1', occasion: 'birthday', for: 'anna' });
		return answerOf(actions.assignStock(routeEvent({ services, params: { id: 'anna' }, form })));
	};

	it('sends the one stock.assign command and returns to the card', async () => {
		const sent: unknown[] = [];
		const services = commanding({
			'stock.assign': async (_actor, payload) => {
				sent.push(payload);
				return { giftIds: ['g1'] };
			}
		});
		expect(await assign(services)).toEqual({
			kind: 'redirect',
			status: 303,
			location: '/contacts/anna#section-gifts'
		});
		expect(sent).toEqual([
			{
				stockItemId: 's1',
				contactIds: ['anna'],
				occasion: 'birthday',
				giver: null,
				coGivers: []
			}
		]);
	});

	it('says a refusal in the sheet of that item', async () => {
		const services = commanding({
			'stock.assign': async () => {
				throw new InvalidGiftError(phrase('errors.stock.noneFree'));
			}
		});
		expect(await assign(services)).toEqual({
			kind: 'fail',
			status: 400,
			data: { stockAssignError: { stockItemId: 's1', message: t('errors.stock.noneFree') } }
		});
	});
});

const commanding = (handlers: Partial<CommandHandlers>): FakeServices => ({
	offline: { commandDeps: commandDepsWith(handlers) }
});

const remove = (services: FakeServices, giftId = 'g1') =>
	answerOf(
		actions.removeGift(routeEvent({ services, params: { id: 'anna' }, form: formOf({ giftId }) }))
	);

describe('removeGift', () => {
	it('removes the gift and returns to the card', async () => {
		const removed: unknown[] = [];
		const services = commanding({
			'gift.remove': async (_actor, payload) => {
				removed.push(payload);
				return { giftId: 'g1' };
			}
		});
		expect(await remove(services)).toEqual({
			kind: 'redirect',
			status: 303,
			location: '/contacts/anna#section-gifts'
		});
		expect(removed).toEqual([{ contactId: 'anna', giftId: 'g1' }]);
	});

	it('answers 404 for a gift already gone, with the reason on its row', async () => {
		const services = commanding({
			'gift.remove': async () => {
				throw new GiftGoneError();
			}
		});
		expect(await remove(services)).toEqual({
			kind: 'fail',
			status: 404,
			data: { giftRowError: { giftId: 'g1', message: t('errors.gift.gone') } }
		});
	});
});

describe('answerGiftWhen', () => {
	const answer = (services: FakeServices, fields: Record<string, string>) =>
		answerOf(
			actions.answerGiftWhen(
				routeEvent({ services, params: { id: 'anna' }, form: formOf({ giftId: 'g1', ...fields }) })
			)
		);
	const answering = (answers: unknown[]) =>
		commanding({
			'gift.answerWhen': async (_actor, payload) => {
				answers.push(payload);
				return { giftId: 'g1' };
			}
		});

	it('keeps the idea as a plain one, or moves it to the when the picker chose', async () => {
		const answers: unknown[] = [];
		const services = answering(answers);
		expect(await answer(services, { whenKind: 'now' })).toMatchObject({ kind: 'redirect' });
		await answer(services, { whenKind: 'at_age', whenAge: '10' });
		expect(answers).toEqual([
			{ contactId: 'anna', giftId: 'g1', when: null },
			{ contactId: 'anna', giftId: 'g1', when: { kind: 'at_age', age: 10 } }
		]);
	});

	it('refuses an answer without any when on its row', async () => {
		expect(await answer(answering([]), {})).toEqual({
			kind: 'fail',
			status: 400,
			data: { giftRowError: { giftId: 'g1', message: t('errors.gift.badWhen') } }
		});
	});
});

describe('markGiftBought on the card (§2.25.9)', () => {
	it('marks the idea bought, and takes it back when the field is left out', async () => {
		const marks: unknown[] = [];
		const services = commanding({
			'gift.markBought': async (_actor, payload) => {
				marks.push(payload);
				return { giftId: 'g1' };
			}
		});
		const mark = (fields: Record<string, string>) =>
			answerOf(
				actions.markGiftBought(
					routeEvent({
						services,
						params: { id: 'anna' },
						form: formOf({ giftId: 'g1', ...fields })
					})
				)
			);
		expect(await mark({ bought: 'on' })).toMatchObject({ kind: 'redirect' });
		await mark({});
		expect(marks).toEqual([
			{ contactId: 'anna', giftId: 'g1', bought: true },
			{ contactId: 'anna', giftId: 'g1', bought: false }
		]);
	});

	it('carries where it waits and the surprise its author kept', async () => {
		const marks: unknown[] = [];
		const services = commanding({
			'gift.markBought': async (_actor, payload) => {
				marks.push(payload);
				return { giftId: 'g1' };
			}
		});
		await answerOf(
			actions.markGiftBought(
				routeEvent({
					services,
					params: { id: 'anna' },
					form: formOf({ giftId: 'g1', bought: 'on', storedAt: 'cellar', surprise: 'kept' })
				})
			)
		);
		expect(marks).toEqual([
			{
				contactId: 'anna',
				giftId: 'g1',
				bought: true,
				storedAt: 'cellar',
				hiddenFromRecipient: true
			}
		]);
	});
});

describe('assignGift on the card (§2.25.12)', () => {
	const assigning = (sent: unknown[]) =>
		commanding({
			'gift.assign': async (_actor, payload) => {
				sent.push(payload);
				return { giftId: 'g1' };
			}
		});
	const assign = (services: FakeServices, fields: Record<string, string>) =>
		answerOf(
			actions.assignGift(
				routeEvent({ services, params: { id: 'anna' }, form: formOf({ giftId: 'g1', ...fields }) })
			)
		);

	it('gives it to a person or the household, or frees it, keeping the when without a picker', async () => {
		const sent: unknown[] = [];
		const services = assigning(sent);
		expect(await assign(services, { giver: 'sandra' })).toMatchObject({ kind: 'redirect' });
		await assign(services, { giver: 'household' });
		await assign(services, { giver: '' });
		await assign(services, { giver: 'sandra', free: 'on' });
		expect(sent).toEqual([
			{ contactId: 'anna', giftId: 'g1', giver: { contactId: 'sandra' }, coGivers: [] },
			{ contactId: 'anna', giftId: 'g1', giver: { household: true }, coGivers: [] },
			{ contactId: 'anna', giftId: 'g1', giver: null, coGivers: [] },
			{ contactId: 'anna', giftId: 'g1', giver: null, coGivers: [] }
		]);
	});

	it('gives it to several together: the first posted giver, the others beside', async () => {
		const sent: unknown[] = [];
		const services = assigning(sent);
		await answerOf(
			actions.assignGift(
				routeEvent({
					services,
					params: { id: 'anna' },
					form: formOf({ giftId: 'g1', giver: ['sandra', 'marco'] })
				})
			)
		);
		expect(sent).toEqual([
			{
				contactId: 'anna',
				giftId: 'g1',
				giver: { contactId: 'sandra' },
				coGivers: [{ contactId: 'marco' }]
			}
		]);
	});

	it('sends the when the picker chose, and the surprise when the form asks it', async () => {
		const sent: unknown[] = [];
		const services = assigning(sent);
		await assign(services, {
			giver: 'sandra',
			whenKind: 'at_age',
			whenAge: '10',
			surprise: 'kept'
		});
		await assign(services, { giver: 'sandra', whenKind: 'now', surprise: 'open' });
		expect(sent).toMatchObject([
			{ when: { kind: 'at_age', age: 10 }, hiddenFromRecipient: true },
			{ when: null, hiddenFromRecipient: false }
		]);
	});
});

describe('the visibility choice on the card (§2.25.10)', () => {
	const noting = (sent: unknown[]) =>
		commanding({
			'gift.add': async (_actor, payload) => {
				sent.push(payload);
				return { giftId: 'g1' };
			},
			'gift.edit': async (_actor, payload) => {
				sent.push(payload);
				return { giftId: 'g1' };
			}
		});
	const fields = { title: 'Scarf', state: 'idea', whenKind: 'now' };

	it('sends *Everyone but …* as a shared gift kept from its person, and *Everyone* as one kept from nobody', async () => {
		const sent: unknown[] = [];
		const services = noting(sent);
		const add = (visibility: string) =>
			answerOf(
				actions.addGift(
					routeEvent({ services, params: { id: 'anna' }, form: formOf({ ...fields, visibility }) })
				)
			);
		expect(await add('surprise')).toMatchObject({ kind: 'redirect' });
		await add('shared');
		expect(sent).toMatchObject([
			{ visibility: 'shared', hiddenFromRecipient: true },
			{ visibility: 'shared', hiddenFromRecipient: false }
		]);
	});

	it('sends who gives a new gift, or nobody when the field is left out', async () => {
		const sent: unknown[] = [];
		const services = noting(sent);
		const add = (extra: Record<string, string>) =>
			answerOf(
				actions.addGift(
					routeEvent({
						services,
						params: { id: 'anna' },
						form: formOf({ ...fields, visibility: 'shared', ...extra })
					})
				)
			);
		await add({ giver: 'sandra' });
		await add({});
		expect(sent).toMatchObject([{ giver: { contactId: 'sandra' } }, { giver: null }]);
	});

	it('sends a private gift as kept from nobody, on an edit too', async () => {
		const sent: unknown[] = [];
		await answerOf(
			actions.editGift(
				routeEvent({
					services: noting(sent),
					params: { id: 'anna' },
					form: formOf({ giftId: 'g1', title: 'Scarf', visibility: 'private' })
				})
			)
		);
		expect(sent).toMatchObject([
			{ giftId: 'g1', visibility: 'private', hiddenFromRecipient: false }
		]);
	});
});

describe('addGiftBy', () => {
	const give = (services: FakeServices, fields: Record<string, string>) =>
		answerOf(
			actions.addGiftBy(routeEvent({ services, params: { id: 'tomy' }, form: formOf(fields) }))
		);

	it('notes an idea on the person it is for, with the page’s person as its giver', async () => {
		const added: unknown[] = [];
		const services = commanding({
			'gift.add': async (_actor, payload) => {
				added.push(payload);
				return { giftId: 'g1' };
			}
		});
		expect(await give(services, { title: 'Candle', for: 'sandra', visibility: 'shared' })).toEqual({
			kind: 'redirect',
			status: 303,
			location: '/contacts/tomy#section-gifts'
		});
		expect(added).toMatchObject([
			{
				contactId: 'sandra',
				state: 'idea',
				title: 'Candle',
				giver: { contactId: 'tomy' },
				visibility: 'shared'
			}
		]);
	});

	it('asks for the recipient when none was chosen', async () => {
		expect(await give(commanding({}), { title: 'Candle' })).toEqual({
			kind: 'fail',
			status: 400,
			data: { giftError: t('errors.gift.needRecipient') }
		});
	});
});

describe('the value of a gift (§2.25.16)', () => {
	const edit = (services: FakeServices, fields: Record<string, string>) =>
		answerOf(
			actions.editGift(
				routeEvent({
					services,
					params: { id: 'anna' },
					form: formOf({ giftId: 'g1', title: 'Teapot', visibility: 'shared', ...fields })
				})
			)
		);
	const editing = (edits: Record<string, unknown>[]) =>
		commanding({
			'gift.edit': async (_actor, payload) => {
				edits.push(payload as Record<string, unknown>);
				return { giftId: 'g1' };
			}
		});

	it('sends a whole number, clears it when blank, and leaves it alone when the form has none', async () => {
		const edits: Record<string, unknown>[] = [];
		const services = editing(edits);
		await edit(services, { value: "1'250" });
		await edit(services, { value: '' });
		await edit(services, {});
		expect(edits.map((e) => e.value)).toEqual([1250, null, undefined]);
	});

	it('refuses what is no whole number, under the field', async () => {
		const edits: Record<string, unknown>[] = [];
		expect(await edit(editing(edits), { value: '12.50' })).toMatchObject({
			kind: 'fail',
			status: 400,
			data: { giftRowError: { giftId: 'g1', message: t('errors.gift.badValue') } }
		});
		expect(edits).toEqual([]);
	});
});

describe('moveGift — Für jemand anderen… (D22)', () => {
	const moving = (moves: unknown[]) =>
		commanding({
			'gift.move': async (_actor, payload) => {
				moves.push(payload);
				return { giftId: 'g1' };
			}
		});
	const move = (services: FakeServices, fields: Record<string, string>) =>
		answerOf(
			actions.moveGift(
				routeEvent({ services, params: { id: 'anna' }, form: formOf({ giftId: 'g1', ...fields }) })
			)
		);

	it('sends the gift to the person chosen and returns to the card', async () => {
		const moves: unknown[] = [];
		expect(await move(moving(moves), { to: 'tomy' })).toEqual({
			kind: 'redirect',
			status: 303,
			location: '/contacts/anna#section-gifts'
		});
		expect(moves).toEqual([{ contactId: 'anna', giftId: 'g1', to: 'tomy' }]);
	});

	it('refuses on the row when nobody was chosen, and sends nothing', async () => {
		const moves: unknown[] = [];
		expect(await move(moving(moves), {})).toEqual({
			kind: 'fail',
			status: 400,
			data: { giftRowError: { giftId: 'g1', message: t('errors.gift.needRecipient') } }
		});
		expect(moves).toEqual([]);
	});
});

describe('saving a new when on a bought gift (§2.25.9)', () => {
	async function boughtGiftService() {
		const gifts = fakeGifts(() => null);
		await gifts.insert({
			...NO_GIVER,
			id: 'g1',
			contactId: 'anna',
			createdBy: 'u1',
			visibility: 'shared',
			hiddenFromRecipient: false,
			state: 'bought',
			title: 'Bike',
			note: null,
			url: null,
			givenOn: null,
			occasion: null,
			when: { kind: 'on_date', on: '2027-12-30' },
			whenCheckedOn: null,
			groupId: null,
			storedAt: null,
			value: null,
			stockItemId: null,
			createdAt: 0,
			updatedAt: 0
		});
		const deps: GiftDeps = {
			gifts,
			ownPeople: fakeOwnPeople(),
			kinship: fakeKinship(),
			contacts: {
				async findByIdVisibleTo() {
					return { recordedBirth: null, birthDatePrecision: null } as never;
				}
			},
			ids: { next: () => 'unused' },
			clock: { now: () => Date.UTC(2026, 9, 8, 9) }
		};
		const services = commanding({
			// The schema's optional keys may hold `undefined`, which the use-case's input does not.
			'gift.edit': (actor, { hiddenFromRecipient, when, value, ...payload }) =>
				editGift(deps, actor, {
					...payload,
					...(hiddenFromRecipient !== undefined && { hiddenFromRecipient }),
					...(when !== undefined && { when }),
					...(value !== undefined && { value })
				})
		});
		const save = (whenOn: string) =>
			answerOf(
				actions.editGift(
					routeEvent({
						services,
						params: { id: 'anna' },
						form: formOf({
							giftId: 'g1',
							title: 'Bike',
							visibility: 'shared',
							whenKind: 'on_date',
							whenOn
						})
					})
				)
			);
		return { gifts, save };
	}

	it('stores the day the form posts', async () => {
		const { gifts, save } = await boughtGiftService();
		expect(await save('2026-12-30')).toMatchObject({ kind: 'redirect' });
		expect(gifts.rows.get('g1')?.when).toEqual({ kind: 'on_date', on: '2026-12-30' });
	});

	it('shows on the row why a day gone by is refused', async () => {
		const { save } = await boughtGiftService();
		expect(await save('2026-10-07')).toEqual({
			kind: 'fail',
			status: 400,
			data: { giftRowError: { giftId: 'g1', message: t('errors.when.dayPassed') } }
		});
	});
});

import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import type { CommandHandlers } from '#lib/server/domain/commands/dispatch.js';
import { InvalidGiftError } from '#lib/server/domain/gifts/gifts.js';
import { StockItemGoneError } from '#lib/server/domain/gifts/stock.js';
import { phrase } from '#lib/i18n/phrase.js';
import { commandDepsWith } from '#lib/server/domain/testing/index.js';
import {
	answerOf,
	formOf,
	MEMBER,
	routeEvent,
	type FakeServices
} from '#lib/server/testing/index.js';
import { actions, load } from './+page.server';
import { giftStockItem } from '#lib/server/db/schema/index.js';
import { createServices } from '#lib/server/services/app-services.js';
import { changeSetDb } from '#lib/server/domain/testing/change-set-db.js';
import type { StockCodeDeps } from '#lib/server/domain/gifts/stock-code.js';
import type { StockRead, StockRepository } from '#lib/server/domain/gifts/stock.js';
import type { StockPictureDeps } from '#lib/server/domain/gifts/stock-picture.js';

// The stock's forms (docs/dev/02 §2.25.17): a wrong number is said before anything is sent, a refusal comes back to the form it came from.

const t = createTranslator('en');

const commanding = (handlers: Partial<CommandHandlers>): FakeServices => ({
	offline: { commandDeps: commandDepsWith(handlers) }
});

const nothingSent = () => {
	const sent: unknown[] = [];
	const record = async (_actor: unknown, payload: unknown) => {
		sent.push(payload);
		return { stockItemId: 's1', raisedBy: null };
	};
	return {
		sent,
		services: commanding({ 'stock.add': record, 'stock.edit': record, 'stock.remove': record })
	};
};

const post = (
	action: 'addStock' | 'editStock' | 'removeStock' | 'assignStock',
	services: FakeServices,
	fields: Record<string, string>
) => answerOf(actions[action](routeEvent({ services, params: {}, form: formOf(fields) })));

const BACK = { kind: 'redirect' as const, status: 303, location: '/gifts/stock' };

describe('addStock', () => {
	it('adds the item as the form describes it and returns to the stock', async () => {
		const { sent, services } = nothingSent();
		expect(
			await post('addStock', services, {
				title: 'Puzzle 500',
				count: '3',
				storedAt: 'Attic',
				ageFrom: '6',
				value: '25',
				boughtOn: '2026-12-01'
			})
		).toEqual(BACK);
		expect(sent).toEqual([
			{
				title: 'Puzzle 500',
				note: null,
				url: null,
				value: 25,
				count: 3,
				ageFrom: 6,
				ageTo: null,
				boughtOn: '2026-12-01',
				boughtAt: null,
				storedAt: 'Attic',
				ean: null,
				description: null,
				visibility: 'shared'
			}
		]);
	});

	it('refuses a count of none or past the most, and sends nothing', async () => {
		const { sent, services } = nothingSent();
		for (const count of ['0', '100', 'two', ''])
			expect(await post('addStock', services, { title: 'Kite', count })).toEqual({
				kind: 'fail',
				status: 400,
				data: {
					stockAddError: t('errors.stock.badCount', { max: 99 })
				}
			});
		expect(sent).toEqual([]);
	});

	it('refuses an age out of range and ages the wrong way round, and sends nothing', async () => {
		const { sent, services } = nothingSent();
		expect(await post('addStock', services, { title: 'Kite', count: '1', ageTo: '200' })).toEqual({
			kind: 'fail',
			status: 400,
			data: { stockAddError: t('errors.stock.badAge', { max: 150 }) }
		});
		expect(
			await post('addStock', services, { title: 'Kite', count: '1', ageFrom: '9', ageTo: '4' })
		).toEqual({
			kind: 'fail',
			status: 400,
			data: { stockAddError: t('errors.stock.agesReversed') }
		});
		expect(sent).toEqual([]);
	});

	it('says a title is needed when it is blank', async () => {
		const { sent, services } = nothingSent();
		expect(await post('addStock', services, { title: ' ', count: '1' })).toEqual({
			kind: 'fail',
			status: 400,
			data: { stockAddError: t('errors.gift.needTitle') }
		});
		expect(sent).toEqual([]);
	});

	it('shows the use-case’s refusal on the form', async () => {
		const services = commanding({
			'stock.add': async () => {
				throw new InvalidGiftError(phrase('errors.stock.boughtLater'));
			}
		});
		expect(
			await post('addStock', services, { title: 'Kite', count: '1', boughtOn: '2099-01-01' })
		).toEqual({
			kind: 'fail',
			status: 400,
			data: { stockAddError: t('errors.stock.boughtLater') }
		});
	});
});

describe('editStock', () => {
	it('rewrites the item the form names', async () => {
		const { sent, services } = nothingSent();
		expect(
			await post('editStock', services, {
				stockItemId: 's1',
				title: 'Puzzle',
				count: '2',
				visibility: 'private'
			})
		).toEqual(BACK);
		expect(sent).toEqual([
			expect.objectContaining({ stockItemId: 's1', count: 2, visibility: 'private' })
		]);
	});

	it('answers 404 for an item gone or of another household, on that item’s form', async () => {
		const services = commanding({
			'stock.edit': async () => {
				throw new StockItemGoneError();
			}
		});
		expect(
			await post('editStock', services, { stockItemId: 'theirs', title: 'Puzzle', count: '2' })
		).toEqual({
			kind: 'fail',
			status: 404,
			data: { stockError: { stockItemId: 'theirs', message: t('errors.stock.gone') } }
		});
	});

	it('refuses a count below the pieces handed out with the use-case’s sentence', async () => {
		const services = commanding({
			'stock.edit': async () => {
				throw new InvalidGiftError(phrase('errors.stock.belowAssigned', { count: 2 }));
			}
		});
		expect(
			await post('editStock', services, { stockItemId: 's1', title: 'Puzzle', count: '1' })
		).toEqual({
			kind: 'fail',
			status: 400,
			data: {
				stockError: { stockItemId: 's1', message: t('errors.stock.belowAssigned', { count: 2 }) }
			}
		});
	});
});

describe('editStock from a page still on 0.1.36', () => {
	/** Every field that version's form posts. */
	const OLD_FORM = {
		stockItemId: 's1',
		title: 'Puzzle',
		count: '4',
		storedAt: 'Attic',
		boughtOn: '',
		note: '',
		url: '',
		value: '',
		ageFrom: '',
		ageTo: '',
		boughtAt: '',
		visibility: 'shared'
	};
	const stored = async (fields: Record<string, string>) => {
		const world = changeSetDb(createServices);
		world.db
			.insert(giftStockItem)
			.values({
				id: 's1',
				householdId: 'h1',
				createdBy: 'u1',
				title: 'Puzzle',
				count: 3,
				ean: '4002051741938',
				description: 'Ages 6+'
			})
			.run();
		const answer = await answerOf(
			actions.editStock(
				routeEvent({
					services: world.services,
					user: { ...MEMBER, id: 'u1', householdId: 'h1' },
					params: {},
					form: formOf(fields)
				})
			)
		);
		expect(answer).toEqual(BACK);
		const { count, ean, description } = world.db.select().from(giftStockItem).get()!;
		return { count, ean, description };
	};

	it('changes the count and keeps the code and the description it does not know', async () => {
		expect(await stored(OLD_FORM)).toEqual({
			count: 4,
			ean: '4002051741938',
			description: 'Ages 6+'
		});
	});

	it('clears both where the form sends them empty', async () => {
		expect(await stored({ ...OLD_FORM, ean: '', description: '' })).toEqual({
			count: 4,
			ean: null,
			description: null
		});
	});
});

describe('editStock with a picture', () => {
	const recording = (refuseEdit = false) => {
		const sent: [string, unknown][] = [];
		const services = commanding({
			'stock.edit': async () => {
				if (refuseEdit) throw new StockItemGoneError();
				sent.push(['stock.edit', null]);
				return { stockItemId: 's1' };
			},
			'stock.pictureFor': async (_actor, payload) => {
				sent.push(['stock.pictureFor', payload]);
				return { stockItemId: 's1', raisedBy: null };
			},
			'stock.photoRemove': async (_actor, payload) => {
				sent.push(['stock.photoRemove', payload]);
				return { stockItemId: 's1' };
			}
		});
		return { sent, services };
	};
	const fields = { stockItemId: 's1', title: 'Kite', count: '1' };
	const PARENT = '01JAAAAAAAAAAAAAAAAAAAAAAA';

	it('announces a new picture after the change', async () => {
		const { sent, services } = recording();
		expect(await post('editStock', services, { ...fields, pictureForId: PARENT })).toEqual(BACK);
		expect(sent).toEqual([
			['stock.edit', null],
			['stock.pictureFor', { stockItemId: 's1' }]
		]);
	});

	it('answers a form that stays in place, and still handles the picture', async () => {
		const { sent, services } = recording();
		expect(
			await post('editStock', services, { ...fields, removePicture: 'yes', stays: '1' })
		).toEqual({ kind: 'data', data: { changeSetId: null } });
		expect(sent.map(([type]) => type)).toEqual(['stock.edit', 'stock.photoRemove']);
	});

	it('removes the picture when asked to', async () => {
		const { sent, services } = recording();
		expect(await post('editStock', services, { ...fields, removePicture: 'yes' })).toEqual(BACK);
		expect(sent).toEqual([
			['stock.edit', null],
			['stock.photoRemove', { stockItemId: 's1' }]
		]);
	});

	it('touches no picture when the change is refused', async () => {
		const { sent, services } = recording(true);
		const extras: Record<string, string>[] = [{ pictureForId: PARENT }, { removePicture: 'yes' }];
		for (const extra of extras)
			expect(await post('editStock', services, { ...fields, ...extra })).toMatchObject({
				kind: 'fail',
				status: 404
			});
		expect(sent).toEqual([]);
	});

	it('says why when the picture cannot be removed', async () => {
		const services = commanding({
			'stock.edit': async () => ({ stockItemId: 's1' }),
			'stock.photoRemove': async () => {
				throw new StockItemGoneError();
			}
		});
		expect(await post('editStock', services, { ...fields, removePicture: 'yes' })).toEqual({
			kind: 'fail',
			status: 404,
			data: { stockError: { stockItemId: 's1', message: t('errors.stock.gone') } }
		});
	});
});

describe('removeStock', () => {
	it('removes the item the form names', async () => {
		const { sent, services } = nothingSent();
		expect(await post('removeStock', services, { stockItemId: 's1' })).toEqual(BACK);
		expect(sent).toEqual([{ stockItemId: 's1' }]);
	});

	it('answers 404 for an item gone or of another household', async () => {
		const services = commanding({
			'stock.remove': async () => {
				throw new StockItemGoneError();
			}
		});
		expect(await post('removeStock', services, { stockItemId: 'theirs' })).toEqual({
			kind: 'fail',
			status: 404,
			data: { stockError: { stockItemId: 'theirs', message: t('errors.stock.gone') } }
		});
	});
});

describe('assignStock', () => {
	it('sends the item, everyone picked, the occasion and the givers, and returns to the stock', async () => {
		const sent: unknown[] = [];
		const services = commanding({
			'stock.assign': async (_actor, payload) => {
				sent.push(payload);
				return { giftIds: ['g1', 'g2'] };
			}
		});
		const form = formOf({ stockItemId: 's1', occasion: 'christmas', giver: 'oma' });
		form.append('for', 'mia');
		form.append('for', 'ben');
		expect(await answerOf(actions.assignStock(routeEvent({ services, params: {}, form })))).toEqual(
			BACK
		);
		expect(sent).toEqual([
			{
				stockItemId: 's1',
				contactIds: ['mia', 'ben'],
				occasion: 'christmas',
				giver: { contactId: 'oma' },
				coGivers: []
			}
		]);
	});

	it('shows the use-case’s refusal in the assign sheet of that item', async () => {
		const services = commanding({
			'stock.assign': async () => {
				throw new InvalidGiftError(phrase('errors.stock.notEnoughFree', { count: 1 }));
			}
		});
		expect(
			await post('assignStock', services, { stockItemId: 's1', occasion: 'now', for: 'mia' })
		).toEqual({
			kind: 'fail',
			status: 400,
			data: { stockAssignError: { stockItemId: 's1', message: 'Only 1 is still free.' } }
		});
	});

	it('answers 404 for an item gone, and refuses an occasion it does not know before sending', async () => {
		const services = commanding({
			'stock.assign': async () => {
				throw new StockItemGoneError();
			}
		});
		expect(
			await post('assignStock', services, { stockItemId: 'gone', occasion: 'now', for: 'mia' })
		).toEqual({
			kind: 'fail',
			status: 404,
			data: { stockAssignError: { stockItemId: 'gone', message: t('errors.stock.gone') } }
		});
		const { sent, services: recording } = nothingSent();
		expect(
			await post('assignStock', recording, { stockItemId: 's1', occasion: 'easter', for: 'mia' })
		).toMatchObject({ kind: 'fail', status: 400 });
		expect(sent).toEqual([]);
	});
});

describe('nameStock', () => {
	const nameless = {
		item: { id: 's1', title: '4002051741938', ean: '4002051741938', updatedAt: 0 },
		photoId: null
	} as StockRead;

	it('answers how many were named and left, of what the signed-in member sees', async () => {
		const askedFor: unknown[] = [];
		const stock = {
			listVisibleTo: async (viewer) => (askedFor.push(viewer), [nameless])
		} as Partial<StockRepository>;
		const services: FakeServices = {
			gifts: {
				stockDeps: { stock } as StockPictureDeps,
				stockCodeDeps: { productSources: null } as StockCodeDeps
			}
		};
		expect(await answerOf(actions.nameStock(routeEvent({ services, params: {} })))).toEqual({
			kind: 'data',
			data: { nameStock: { named: 0, left: 1 } }
		});
		expect(askedFor).toEqual([{ id: MEMBER.id, householdId: MEMBER.householdId }]);
	});
});

describe('load', () => {
	it.each([
		['offers looking names up', [async () => null], true],
		['offers no looking up when it is switched off', null, false]
	])('%s', async (_case, productSources, canLookUp) => {
		const { services } = changeSetDb(createServices);
		services.gifts.stockCodeDeps = { ...services.gifts.stockCodeDeps, productSources };
		const event = routeEvent({ services, params: {}, url: '/gifts/stock' });
		expect(await load(event as never)).toMatchObject({ canLookUp, items: [] });
	});
});

import { fail } from '@sveltejs/kit';
import { readStockForm, type StockFieldMistake } from '#lib/components/gifts/stock-command.js';
import { todayFor } from '#lib/dates/today.js';
import {
	STOCK_MAX_AGE,
	STOCK_MAX_COUNT,
	stockPlaces,
	withSomethingFree
} from '#lib/gifts/stock.js';
import { requireViewer } from '#lib/server/auth/guards.js';
import { systemClock } from '#lib/server/clock.js';
import { giftPlaces } from '#lib/server/domain/gifts/bought.js';
import { membersOwnPeopleOf } from '#lib/server/domain/gifts/giver.js';
import { listStock, StockItemGoneError } from '#lib/server/domain/gifts/stock.js';
import { say } from '#lib/server/i18n/say.js';
import type { Viewer } from '#lib/server/access/visibility.js';
import type { RequestEvent } from '@sveltejs/kit';
import { applyCommandFromForm, textOf, type CommandFormEdge } from '../../_shared/command-form';
import { giversOf } from '../../_shared/gift-commands';
import type { Actions, PageServerLoad } from './$types';

// The household's stock of presents bought ahead (docs/dev/02 §2.25.17): the list, and adding, changing and removing an item.

/** Where every stock form lands once it worked. */
const STOCK_PATH = '/gifts/stock';

const STOCK_FORM: CommandFormEdge = {
	fieldErrors: {
		title: 'errors.gift.needTitle',
		url: 'errors.gift.badLink',
		value: 'errors.gift.badValue'
	},
	couldNotSave: 'errors.stock.couldNotSave',
	isGone: (error) => error instanceof StockItemGoneError
};

/** The household's own people the viewer may see, for *Who gives?* on the assign sheet (§2.25.12). */
async function householdGiversFor(locals: RequestEvent['locals'], viewer: Viewer) {
	const deps = locals.services.gifts.giftDeps;
	const ids = await membersOwnPeopleOf(deps, {
		userId: viewer.id,
		householdId: viewer.householdId
	});
	const found = await Promise.all(ids.map((id) => deps.contacts.findByIdVisibleTo(viewer, id)));
	return found.flatMap((person) =>
		person ? [{ id: person.id, name: person.displayName, hint: null }] : []
	);
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const viewer = requireViewer(locals);
	const [items, places, householdGivers] = await Promise.all([
		listStock(locals.services.gifts.stockDeps, viewer),
		giftPlaces(locals.services.gifts.giftDeps, viewer),
		householdGiversFor(locals, viewer)
	]);
	return {
		today: todayFor(systemClock),
		viewerId: viewer.id,
		items,
		stockFree: withSomethingFree(items),
		places: stockPlaces(items, places),
		householdGivers,
		// `/gifts/stock?add` (the command palette's *Add to stock*) opens the form straight away.
		adding: url.searchParams.has('add')
	};
};

function mistakeMessage(locals: RequestEvent['locals'], mistake: StockFieldMistake): string {
	if (mistake === 'count') return say(locals, 'errors.stock.badCount', { max: STOCK_MAX_COUNT });
	if (mistake === 'age') return say(locals, 'errors.stock.badAge', { max: STOCK_MAX_AGE });
	if (mistake === 'ages') return say(locals, 'errors.stock.agesReversed');
	return say(locals, 'errors.gift.badValue');
}

/** A refusal of the add form; its key is the one the outbox answers a refusal under. */
const addFailure = (message: string, status: number) => fail(status, { stockAddError: message });

/** A refusal of one item's form, said on that item. */
const failure = (stockItemId: string) => (message: string, status: number) =>
	fail(status, { stockError: { stockItemId, message } });

const ASSIGN_FORM: CommandFormEdge = {
	fieldErrors: {},
	couldNotSave: 'errors.stock.couldNotAssign',
	isGone: (error) => error instanceof StockItemGoneError
};

/** A refusal of the assign sheet, said in it. */
const assignFailure = (stockItemId: string) => (message: string, status: number) =>
	fail(status, { stockAssignError: { stockItemId, message } });

/** The stock names no person; the form edge still wants one, and the payloads drop it. */
const TARGET = { contactId: '', back: STOCK_PATH };

export const actions = {
	/** *Add to stock* when the outbox could not take it: the reason comes back to the form. */
	addStock: async ({ request, locals }) => {
		const form = await request.formData();
		const reading = readStockForm(form);
		if (!reading.ok) return addFailure(mistakeMessage(locals, reading.mistake), 400);
		return applyCommandFromForm(
			locals,
			form,
			'stock.add',
			reading.content,
			STOCK_FORM,
			TARGET,
			addFailure
		);
	},

	/** An item rewritten; the count is the one the member is shown (§2.25.17). */
	editStock: async ({ request, locals }) => {
		const form = await request.formData();
		const stockItemId = textOf(form, 'stockItemId') ?? '';
		const reading = readStockForm(form);
		if (!reading.ok) return failure(stockItemId)(mistakeMessage(locals, reading.mistake), 400);
		return applyCommandFromForm(
			locals,
			form,
			'stock.edit',
			{ ...reading.content, stockItemId },
			STOCK_FORM,
			TARGET,
			failure(stockItemId)
		);
	},

	/** *Assign…*: a gift of their own for each person picked (§2.25.17). */
	assignStock: async ({ request, locals }) => {
		const form = await request.formData();
		const stockItemId = textOf(form, 'stockItemId') ?? '';
		return applyCommandFromForm(
			locals,
			form,
			'stock.assign',
			{
				stockItemId,
				contactIds: form.getAll('for').map(String),
				occasion: textOf(form, 'occasion'),
				...giversOf(form)
			},
			ASSIGN_FORM,
			TARGET,
			assignFailure(stockItemId)
		);
	},

	/** The item leaves the stock; its gifts stay with their people. */
	removeStock: async ({ request, locals }) => {
		const form = await request.formData();
		const stockItemId = textOf(form, 'stockItemId') ?? '';
		return applyCommandFromForm(
			locals,
			form,
			'stock.remove',
			{ stockItemId },
			STOCK_FORM,
			TARGET,
			failure(stockItemId)
		);
	}
} satisfies Actions;

import { StockItemGoneError } from '#lib/server/domain/gifts/stock.js';
import { fail, type RequestEvent } from '@sveltejs/kit';
import { applyCommandFromForm, textOf, type CommandFormEdge } from './command-form';
import { giversOf } from './gift-commands';

// *Assign…*'s one post, from the stock and from a person's card (docs/dev/02 §2.25.17).

const ASSIGN_FORM: CommandFormEdge = {
	fieldErrors: {},
	couldNotSave: 'errors.stock.couldNotAssign',
	isGone: (error) => error instanceof StockItemGoneError
};

/** `stock.assign` as the sheet posts it, back to `back`; a refusal is said in the sheet of that item. */
export async function assignStockFromForm(
	locals: RequestEvent['locals'],
	request: Request,
	back: string
) {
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
		// The stock names no person; the form edge still wants one, and the payload drops it.
		{ contactId: '', back },
		(message, status) => fail(status, { stockAssignError: { stockItemId, message } })
	);
}

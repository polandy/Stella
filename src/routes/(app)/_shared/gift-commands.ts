import type { CommandType } from '#lib/commands/commands.js';
import { fromFormData } from '#lib/commands/form-data.js';
import { GiftMarkBoughtSchema } from '#lib/commands/gift-todo-payloads.js';
import { giversFromForm, occasionFromForm, visibilityFromForm } from '#lib/gifts/gifts.js';
import { valueFromForm } from '#lib/gifts/value.js';
import { whenFromForm } from '#lib/when/form.js';
import { GiftGoneError } from '#lib/server/domain/gifts/gifts.js';
import { fail, type RequestEvent } from '@sveltejs/kit';
import {
	applyCommandFromForm,
	textOf,
	type CommandFormEdge,
	type CommandFormTarget
} from './command-form';

export { textOf };

// Shared by the Gifts card and the ideas list (docs/dev/02 §2.25.6, docs/dev/04 §4.11.2); occasion and when are read as the outbox's `toCommand` reads them.

export type GiftCommand = Extract<CommandType, `gift.${string}` | `giftGroup.${string}`>;

/** Where a refusal shows: the card, a gift's row, or the panel of a group (§2.25.11). */
export type GiftErrorKey = 'giftError' | 'giftRowError' | 'giftGroupError';

/** The occasion the form chose, as the payload carries it. */
export const occasionOf = (form: FormData) =>
	occasionFromForm(textOf(form, 'occasionChoice'), textOf(form, 'occasionText'));

/** No field leaves the value as it was, a blank clears it, and a non-whole number goes on for the schema to refuse under `value` (§2.25.16). */
export function valueOf(form: FormData): { value?: number | string | null } {
	if (!form.has('value')) return {};
	const raw = textOf(form, 'value');
	const value = valueFromForm(raw);
	return { value: value === 'invalid' ? raw : value };
}

/** Who may see it, as the three-way choice posted it (§2.25.10). */
export const visibilityOf = (form: FormData) => visibilityFromForm(textOf(form, 'visibility'));

/** When the idea is for, as the picker posted it; undefined where the form has no picker. */
export const whenOf = (form: FormData) => whenFromForm((key) => textOf(form, key));

/** One `giver` per person; none, empty or *Wieder frei* means nobody (§2.25.12). */
export const giversOf = (form: FormData) =>
	textOf(form, 'free') ? giversFromForm([]) : giversFromForm(form.getAll('giver').map(String));

/** The surprise a giver's form asks for (§2.25.12, D4); undefined where the form has no such box. */
export function surpriseOf(form: FormData): boolean | undefined {
	const asked = textOf(form, 'surprise');
	return asked === null ? undefined : asked === 'kept';
}

/** *Besorgt…*, *Erledigt* or undone (§2.25.9): a box the form leaves out is never sent as *no*. */
export const boughtOf = (form: FormData) => ({
	...fromFormData(GiftMarkBoughtSchema, form),
	storedAt: textOf(form, 'storedAt') ?? undefined,
	hiddenFromRecipient: surpriseOf(form)
});

/** Which field names which mistake; a gift group's form answers the same way. */
const GIFT_FORM: CommandFormEdge = {
	fieldErrors: {
		title: 'errors.gift.needTitle',
		url: 'errors.gift.badLink',
		value: 'errors.gift.badValue',
		givenOn: 'errors.gift.needDay',
		when: 'errors.gift.badWhen',
		recipients: 'errors.giftGroup.recipients',
		to: 'errors.gift.needRecipient'
	},
	couldNotSave: 'errors.gift.couldNotSave',
	isGone: (error) => error instanceof GiftGoneError
};

/** Whose gift it is, and where the member lands once it worked. */
export type GiftTarget<Reply = never> = CommandFormTarget<Reply>;

/** Back to `target.back` on success, the reason under `errorKey` when refused. */
export async function applyGiftCommand<Reply = never>(
	locals: RequestEvent['locals'],
	form: FormData,
	type: GiftCommand,
	payload: Record<string, unknown>,
	errorKey: GiftErrorKey,
	target: GiftTarget<Reply>
) {
	const giftId = textOf(form, 'giftId');
	const groupId = textOf(form, 'groupId');
	// A row's or a panel's error is shown there, so it says which gift or group it is about.
	const failure = (message: string, status: number) =>
		fail(
			status,
			errorKey === 'giftRowError'
				? { giftRowError: { giftId, message } }
				: errorKey === 'giftGroupError'
					? { giftGroupError: { groupId, message } }
					: { giftError: message }
		);
	return applyCommandFromForm(locals, form, type, payload, GIFT_FORM, target, failure);
}

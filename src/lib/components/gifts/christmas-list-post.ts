import * as v from 'valibot';
import { invalidateAll } from '$app/navigation';
import { submitAction } from '#lib/undo/submit-action.js';

/** The list actions of the Christmas card, as an undo posts them. */
export type ListAction = 'putOnList' | 'takeOffList' | 'clearListEntry';

/** Posts one list action for a person and reads the list again; false when the server refused. */
export async function postListAction(action: ListAction, contactId: string): Promise<boolean> {
	const body = new FormData();
	body.set('contactId', contactId);
	try {
		await submitAction((url, init) => window.fetch(url, init), `/gifts?/${action}`, body);
	} catch {
		return false;
	} finally {
		await invalidateAll();
	}
	return true;
}

const Refusal = v.object({ listError: v.string() });

/** The reason a list action was refused with, when its answer carries one. */
export function refusalOf(data: unknown): string | null {
	const parsed = v.safeParse(Refusal, data);
	return parsed.success ? parsed.output.listError : null;
}

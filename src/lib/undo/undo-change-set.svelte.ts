import { deserialize } from '$app/forms';
import { undoAnswerOf } from '#lib/stream/composer-reading.js';
import type { UndoAnswer } from '#lib/stream/composer-send.js';
import { ACTION_HEADER } from './submit-action';

/** Posts a form action from script and reads its answer, whatever it is. */
export async function postAction(action: string, fields: Record<string, string>) {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) body.set(name, value);
	const response = await fetch(action, {
		method: 'POST',
		body,
		headers: { [ACTION_HEADER]: 'true' }
	});
	return deserialize(await response.text());
}

/** Takes a change set back; a broken round trip is an answer too. */
export async function postUndoChangeSet(id: string): Promise<UndoAnswer> {
	try {
		return undoAnswerOf(await postAction('/?/undoChangeSet', { id }));
	} catch {
		return { status: 'failed' };
	}
}

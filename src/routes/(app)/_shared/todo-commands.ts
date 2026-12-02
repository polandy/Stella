import type { CommandType } from '#lib/commands/commands.js';
import { TodoGoneError } from '#lib/server/domain/todos/todos.js';
import { fail, type RequestEvent } from '@sveltejs/kit';
import {
	applyCommandFromForm,
	textOf,
	type CommandFormEdge,
	type CommandFormTarget
} from './command-form';

// Shared by the To-dos card and the household list (docs/dev/02 §2.26, docs/dev/04 §4.11.2).

export type TodoCommand = Extract<CommandType, `todo.${string}`>;

/** The add form's, a row's, or the card's own line for a tick, which has no form to keep open. */
export type TodoErrorKey = 'todoError' | 'todoRowError' | 'todoTickError';

/** Which field names which mistake. */
const TODO_FORM: CommandFormEdge = {
	fieldErrors: {
		title: 'errors.todo.needTitle',
		dueOn: 'errors.todo.needDay'
	},
	couldNotSave: 'errors.todo.couldNotSave',
	isGone: (error) => error instanceof TodoGoneError
};

/** Whose to-do it is, and where the member lands once it worked. */
export type TodoTarget = CommandFormTarget;

/** Back to `target.back` on success, the reason under `errorKey` when refused. */
export async function applyTodoCommand(
	locals: RequestEvent['locals'],
	form: FormData,
	type: TodoCommand,
	payload: Record<string, unknown>,
	errorKey: TodoErrorKey,
	target: TodoTarget
) {
	const todoId = textOf(form, 'todoId');
	// A row's error is shown on its row, so it says which to-do it is about.
	const failure = (message: string, status: number) =>
		fail(
			status,
			errorKey === 'todoRowError'
				? { todoRowError: { todoId, message } }
				: errorKey === 'todoTickError'
					? { todoTickError: message }
					: { todoError: message }
		);
	return applyCommandFromForm(locals, form, type, payload, TODO_FORM, target, failure);
}

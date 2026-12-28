import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import type { CommandHandlers } from '#lib/server/domain/commands/dispatch.js';
import type { Contact } from '#lib/server/domain/contacts/contacts.js';
import { editNote } from '#lib/server/domain/notes/edit-note.js';
import { NoteGoneError, type NoteRepository } from '#lib/server/domain/notes/notes.js';
import {
	commandDepsWith,
	contactRepositoryWith,
	passThroughUnitOfWork
} from '#lib/server/domain/testing/index.js';
import {
	answerOf,
	formOf,
	MEMBER,
	routeEvent,
	type EdgeAnswer,
	type FakeServices
} from '#lib/server/testing/index.js';
import { noteActions as actions } from './notes';

// Removing a note is the command `note.remove`, held for the undo window (docs/dev/02 §2.23); gone and not-yours are both a 404; the route only says whether an admin asks, the domain decides.

const t = createTranslator('en');
const BACK: EdgeAnswer = { kind: 'redirect', status: 303, location: '/contacts/anna' };

/** Anna, whom the viewer sees; `removed` takes what the command is sent. */
function notes(handlers: Partial<CommandHandlers>): FakeServices {
	return {
		people: {
			contactDeps: {
				contacts: contactRepositoryWith({
					findByIdVisibleTo: async (_viewer, id) => (id === 'anna' ? ({ id } as Contact) : null)
				})
			}
		} as never,
		offline: { commandDeps: commandDepsWith(handlers) } as never
	};
}

const post = (services: FakeServices, id: string, user = MEMBER) =>
	answerOf(
		actions.removeNote(
			routeEvent({ services, user, params: { id: 'anna' }, form: formOf({ id }) }) as never
		)
	);

describe('removeNote', () => {
	it('sends the note of the person the URL names and returns to the profile', async () => {
		const sent: unknown[] = [];
		const services = notes({
			'note.remove': async (_actor, payload) => {
				sent.push(payload);
				return { noteId: payload.noteId };
			}
		});
		expect(await post(services, 'n1')).toEqual(BACK);
		expect(sent).toEqual([{ contactId: 'anna', noteId: 'n1' }]);
	});

	it('answers 404 for one gone or not the viewer’s to remove', async () => {
		const services = notes({
			'note.remove': async () => {
				throw new NoteGoneError();
			}
		});
		expect(await post(services, 'gone')).toEqual({
			kind: 'fail',
			status: 404,
			data: { noteError: t('errors.note.gone') }
		});
	});

	it('tells the command whether the one asking is an admin', async () => {
		const asked: (boolean | undefined)[] = [];
		const services = notes({
			'note.remove': async (actor, payload) => {
				asked.push(actor.isAdmin);
				return { noteId: payload.noteId };
			}
		});
		await post(services, 'n1');
		await post(services, 'n1', { ...MEMBER, role: 'admin' });
		expect(asked).toEqual([false, true]);
	});
});

// Editing a note (docs/dev/02 §2.5): the author's alone, online only; gone and not-yours are both a 404.
function editable(written: { id: string; title: string | null; body: string }[]): FakeServices {
	const repo: Pick<NoteRepository, 'findOwn' | 'updateOwn' | 'replaceMentions'> = {
		findOwn: async (_author, id) =>
			id === 'n1' ? { id, contactId: 'anna', visibility: 'shared' } : null,
		updateOwn: async (_author, p) => {
			written.push({ id: p.id, title: p.title, body: p.body });
			return true;
		},
		replaceMentions: async () => {}
	};
	return {
		people: {
			contactDeps: {
				contacts: contactRepositoryWith({
					findByIdVisibleTo: async (_viewer, id) => (id === 'anna' ? ({ id } as Contact) : null)
				})
			},
			directory: { listVisibleTo: async () => [] },
			namesakeContextDeps: {}
		} as never,
		offline: {
			commandDeps: commandDepsWith({
				'note.edit': async (actor, { noteId, title, body, visibility }) => {
					const deps = { notes: repo, clock: { now: () => 1 }, uow: passThroughUnitOfWork };
					const edited = await editNote(
						{ ...deps, directory: { listVisibleTo: async () => [] } },
						actor,
						{ id: noteId, title, body, ...(visibility && { visibility }) }
					);
					if (!edited) throw new NoteGoneError();
					return { noteId };
				}
			})
		} as never
	};
}

const edit = (services: FakeServices, fields: Record<string, string>, contact = 'anna') =>
	answerOf(
		actions.editNote(
			routeEvent({ services, user: MEMBER, params: { id: contact }, form: formOf(fields) }) as never
		)
	);

describe('editNote', () => {
	it('rewrites the note and returns to the profile', async () => {
		const written: { id: string; title: string | null; body: string }[] = [];
		expect(await edit(editable(written), { id: 'n1', title: ' T ', body: 'new' })).toEqual(BACK);
		expect(written).toEqual([{ id: 'n1', title: 'T', body: 'new' }]);
	});

	it('answers 404 for a note gone or not the viewer’s to edit', async () => {
		const written: { id: string; title: string | null; body: string }[] = [];
		expect(await edit(editable(written), { id: 'other', body: 'new' })).toEqual({
			kind: 'fail',
			status: 404,
			data: { noteError: t('errors.note.gone') }
		});
		expect(written).toEqual([]);
	});

	it('answers 404 for a person the viewer cannot see', async () => {
		expect(await edit(editable([]), { id: 'n1', body: 'new' }, 'hidden')).toEqual({
			kind: 'error',
			status: 404,
			message: t('errors.contact.notFound')
		});
	});

	it('says why an empty body is refused', async () => {
		expect(await edit(editable([]), { id: 'n1', body: '  ' })).toEqual({
			kind: 'fail',
			status: 400,
			data: { noteError: t('errors.note.empty') }
		});
	});
});

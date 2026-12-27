import type { ProposedChange } from '../../../assistant/writes';
import { entriesWithPhotos } from '../journal/moment-reads';
import type { ProposalDeps } from './proposals';
import { field, Refused, type Built, type Context } from './proposal-records';

// A proposal's changes to the member's own moments and notes, and to a description and a gender (docs/dev/02 §2.28.16).

const NOT_YOURS = 'only the person who wrote it can change or remove it';

/** The record `recordId` names, which the member must see and have written. */
function written<R extends { id: string; createdBy: string }>(
	{ key, recordId }: { key: string; recordId: string },
	records: readonly R[],
	at: Context
): R {
	const record = records.find(({ id }) => id === recordId);
	if (!record) throw new Refused(key, `no record the member sees has the id ${recordId}`);
	if (record.createdBy !== at.viewer.id) throw new Refused(key, NOT_YOURS);
	return record;
}

/** What such a change does; null for any other. */
export async function buildOwn(
	deps: ProposalDeps,
	at: Context,
	change: ProposedChange,
	contactId: string
): Promise<Built | null> {
	const { viewer } = at;
	switch (change.action) {
		case 'moment_change': {
			const moments = await deps.moments.journal.listForContactVisibleTo(viewer, contactId);
			const { id: entryId } = written(change, moments, at);
			return {
				shown: { fields: field('text', change.text), effects: [] },
				command: {
					type: 'journal.edit',
					payload: { contactId, entryId, body: change.text, title: null }
				}
			};
		}
		case 'moment_remove': {
			const moments = await deps.moments.journal.listForContactVisibleTo(viewer, contactId);
			const { id: entryId } = written(change, moments, at);
			const held = await entriesWithPhotos(deps.moments, viewer, contactId, [entryId]);
			if (held.has(entryId))
				throw new Refused(change.key, 'the moment holds photos; it is removed on its page only');
			return {
				shown: { fields: [], effects: [] },
				command: { type: 'journal.remove', payload: { contactId, entryId } }
			};
		}
		case 'note_change': {
			const notes = await deps.changeSets.reads.notes.listForContactVisibleTo(viewer, contactId);
			const { id: noteId, title } = written(change, notes, at);
			return {
				shown: { fields: field('text', change.text), effects: [] },
				// Its title is sent along, as a note without one loses it.
				command: { type: 'note.edit', payload: { contactId, noteId, body: change.text, title } }
			};
		}
		case 'describe':
			return {
				shown: { fields: field('description', change.text), effects: [] },
				command: { type: 'contact.describe', payload: { contactId, description: change.text } }
			};
		case 'gender_set':
			return {
				shown: { fields: field('gender', change.gender), effects: [] },
				command: { type: 'contact.setGender', payload: { contactId, gender: change.gender } }
			};
		default:
			return null;
	}
}

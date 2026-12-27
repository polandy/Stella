import type { PersonChange, PersonCommand, Picks } from './person-change';
import { joinedValues } from './person-facts';
import type { Proposal } from './proposals';
import { result } from './record-shapes';
import { titleShown, type RecordEntry } from './records';
import { reworded } from './rewording';
import { storedText } from './stored-text';

// A moment or a note of the member's own put right (docs/dev/02 §2.28.16): the words said are replaced, the rest and its mentions stay.

export function ownTextChange(
	kind: 'momentChange' | 'noteChange',
	proposal: Proposal,
	contactId: string,
	entry: RecordEntry,
	picks: Picks
): PersonChange {
	const name = kind === 'noteChange' ? 'fact' : 'text';
	const before = titleShown(entry);
	const typed = picks.text(name);
	const found = reworded(before, proposal.text, proposal.renamed ?? '');
	const after = typed ?? found ?? before;
	const isLost = typed === undefined ? found === null : after === before && found === null;
	const field = { name, before: isLost ? null : before, after, edit: 'lines' } as const;
	// A note's title is compared too, as the change sends it along.
	const expect = kind === 'noteChange' ? joinedValues([entry.title, entry.also]) : entry.title;
	const blocked = isLost
		? 'reword'
		: !after.trim()
			? 'empty'
			: after.trim() === before.trim()
				? 'onRecord'
				: null;
	if (blocked) return result(kind, [field], { expect, blocked });
	const body = storedText(after.trim(), entry.content?.handles);
	const command: PersonCommand =
		kind === 'noteChange'
			? { type: 'note.edit', payload: { contactId, noteId: entry.id, body, title: entry.also } }
			: { type: 'journal.edit', payload: { contactId, entryId: entry.id, body, title: null } };
	return result(kind, [field], { expect, command });
}

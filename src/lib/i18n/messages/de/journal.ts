import { genitive } from '../../genitive';
import type { JournalMessages } from '../en/journal';

/** German for `messages/en/journal.ts`. */
export const journal: JournalMessages = {
	'journal.title': (p) => `${genitive(p.name)} Tagebuch · Stella`,
	'journal.heading': 'Tagebuch',
	'journal.intro': (p) => `Momente aus ${genitive(p.name)} Leben, Tag für Tag.`,
	'journal.newEntry': 'Moment festhalten',
	'journal.titleOptional': 'Titel (optional)',
	'journal.entry': 'Moment',
	'journal.bodyPlaceholder': 'Was ist passiert?',
	'journal.bodyHint': '@ für Personen, # für Schlagwörter, auch Markdown',
	'journal.joinsThatDay': 'Wird deinem Moment von diesem Tag hinzugefügt.',
	'journal.draft.back': 'Wieder da, noch nicht gespeichert.',
	'journal.draft.backWithoutPhotos': 'Wieder da, aber ohne Fotos. Wähle sie neu aus.',
	'journal.draft.discard': 'Verwerfen',
	'journal.focus.open': 'Fokus',
	'journal.focus.leave': 'Verlassen',
	'journal.focus.leaveLabel': 'Fokus verlassen',
	'journal.focus.mention': 'Person erwähnen',
	'journal.focus.tag': 'Schlagwort hinzufügen',
	'journal.saveEntry': 'Moment speichern',
	'journal.byYou': 'von dir',
	'journal.by': (p) => `von ${p.author}`,
	'journal.editEntry': 'Moment bearbeiten',
	'journal.saveChanges': 'Änderungen speichern',
	'journal.changesDiscarded': 'Änderungen verworfen',
	'journal.editSaveFailed': 'Die Änderungen konnten nicht gespeichert werden. Versuche es erneut.',
	'journal.deleteEntry': 'Moment löschen',
	'journal.entryRemoved': 'Moment entfernt',
	'journal.removedFor': (p) => `Moment entfernt für ${p.names}`,
	'journal.with': (p) => `mit ${p.names}`,
	'journal.subjects.label': 'Über',
	'journal.subjects.add': 'Person hinzufügen',
	'journal.subjects.lastOne': 'Ein Moment handelt von jemandem. Um ihn loszuwerden, lösche ihn.',
	'journal.edit.photos': 'Fotos',
	'journal.edit.removePhoto': (p) => `Foto ${p.n} von ${p.count} entfernen`,
	'journal.edit.removeNewPhoto': (p) => `Neues Foto ${p.n} von ${p.count} verwerfen`,
	'journal.edit.photosRemoved': (p) =>
		p.count === 1
			? '1 Foto wird beim Speichern entfernt'
			: `${p.count} Fotos werden beim Speichern entfernt`,
	'journal.immichPhotoUnavailable': 'Foto aus Immich nicht verfügbar',
	'journal.photoAlt': (p) => `${p.name}, ${p.day}`,
	'journal.empty.title': 'Noch keine Momente.',
	'journal.empty.hint': (p) =>
		`Halte ${genitive(p.name)} ersten Moment fest – einen Meilenstein, einen lustigen Spruch, einen guten Tag.`,
	'journal.empty.write': 'Ersten Moment festhalten',
	'journal.uploadFailed':
		'Konnte nicht gespeichert werden. Versuche es mit üblichen JPEG- oder PNG-Bildern.',
	'journal.tags.filter': 'Nach Schlagwort filtern',
	'journal.tags.all': 'Alle',
	'journal.tags.onlyYou':
		'Nur du siehst dieses Schlagwort: Es steht nur in deinen privaten Momenten',
	'journal.tags.filtered': (p) => {
		const tags = p.names.map((name) => `#${name}`).join(' + ');
		return p.count === 1 ? `1 Moment mit ${tags}` : `${p.count} Momente mit ${tags}`;
	},
	'journal.tags.showAll': 'Alle zeigen',
	'journal.tags.none': 'Keine Momente mit diesem Schlagwort.',
	'journal.tags.noneHint': 'Ein Schlagwort ist ein #Wort im Text eines Moments.',
	'journal.tags.allTags': 'Alle Schlagwörter',
	'journal.tags.listTitle': 'Schlagwörter',
	'journal.tags.listIntro': 'Worunter euer Haushalt seine Momente ablegt, die häufigsten zuerst.',
	'journal.tags.listHint':
		'Schreib #Wort in einen Moment, um ihm ein Schlagwort zu geben. Ein Schlagwort mit Schloss steht nur in deinen privaten Momenten.',
	'journal.tags.listEmpty': 'Noch keine Schlagwörter',
	'journal.tags.summary': (p) =>
		`${p.moments === 1 ? '1 Moment' : `${p.moments} Momente`} über ${p.people === 1 ? '1 Person' : `${p.people} Personen`}`,
	'journal.tags.unknown': (p) => `Keine Momente mit #${p.name}`
};

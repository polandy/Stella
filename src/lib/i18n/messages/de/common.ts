import type { CommonMessages } from '../en/common';

/** German for `messages/en/common.ts`; the type keeps both catalogues in step. */
export const common: CommonMessages = {
	'common.save': 'Speichern',
	'common.saving': 'Wird gespeichert…',
	'common.cancel': 'Abbrechen',
	'common.updating': 'Wird aktualisiert…',
	'common.remove': 'Entfernen',
	'common.edit': 'Bearbeiten',
	'common.add': 'Hinzufügen',
	'common.close': 'Schließen',
	'common.done': 'Fertig',
	'common.open': 'Öffnen',
	'common.search': 'Suchen',
	'common.loading': 'Wird geladen…',
	'common.undo': 'Rückgängig',
	'undo.done': 'Rückgängig gemacht',
	'undo.failed': 'Das ließ sich nicht rückgängig machen.',
	'undo.needsConnection': 'Rückgängig braucht eine Verbindung.',
	'common.you': 'Du',
	'common.optional': 'optional',
	'common.today': 'heute',
	'common.yesterday': 'gestern',
	'common.tomorrow': 'morgen',
	'common.shared': 'Geteilt',
	'common.private': 'Privat',
	'common.privateInline': 'privat',
	'common.onlyYouSee': 'Das sieht nur du',
	'common.removeFailed': 'Konnte nicht entfernt werden. Es ist wieder auf der Seite.',
	'common.somethingWentWrong': 'Da ist etwas schiefgegangen. Bitte versuche es erneut.',
	'common.visibility': 'Wer das sehen kann',
	'common.pageTitle': (p: { page: string }) => `${p.page} · Stella`
};

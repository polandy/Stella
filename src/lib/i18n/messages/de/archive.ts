import type { ArchiveMessages } from '../en/archive';

/** German for `messages/en/archive.ts`. */
export const archive: ArchiveMessages = {
	'archive.restore.title': 'Aus einem Archiv wiederherstellen',
	'archive.restore.intro':
		'Ein Stella-Archiv wieder einlesen: die Menschen, alles über sie Geschriebene und die Fotos daneben. Was dieser Haushalt schon hat, bleibt genau so, wie es ist – dasselbe Archiv zweimal einzulesen ändert also nichts.',
	'archive.restore.fileLabel': 'Archivdatei (.tar)',
	'archive.restore.fileHint':
		'Die Datei, die dir Einstellungen → Archiv herunterladen gibt – oder ein Ordner, den du entpackt und mit tar wieder gepackt hast.',
	'archive.restore.submit': 'Wiederherstellen',
	'archive.restore.from': (p) => `Wiederhergestellt aus ${p.household}`,
	'archive.restore.exportedOn': (p) => `, exportiert am ${p.day}`,
	'archive.restore.added': (p) => `${p.count} hinzugefügt`,
	'archive.restore.alreadyHere': (p) => `${p.count} schon vorhanden`,
	'archive.restore.nothingNew': 'Dieses Archiv enthielt nichts, was nicht schon da wäre.',
	'archive.restore.photos': (p) =>
		`Fotos: ${p.stored} gespeichert` +
		(p.already > 0 ? `, ${p.already} schon auf der Platte` : '') +
		(p.missing > 0 ? `, ${p.missing} fehlen im Archiv` : '') +
		'.',
	'archive.restore.backToSettings': 'Zurück zu den Einstellungen',
	'archive.restore.seePeople': 'Die Menschen ansehen',
	'archive.restore.chooseFile': 'Bitte wähle das .tar-Archiv zum Wiederherstellen.',
	'archive.restore.tooLarge': (p) =>
		`Dieses Archiv ist größer als die ${p.megabytes} MB, die dieser Import annimmt.`,

	'archive.count': (p) => `${p.count} ${p.what}`,
	'archive.table.contact': (p) => (p.count === 1 ? 'Person' : 'Menschen'),
	'archive.table.relationship': (p) => (p.count === 1 ? 'Beziehung' : 'Beziehungen'),
	'archive.table.relationship_type': (p) => (p.count === 1 ? 'Beziehungsart' : 'Beziehungsarten'),
	'archive.table.contact_field': (p) => (p.count === 1 ? 'Kontaktangabe' : 'Kontaktangaben'),
	'archive.table.important_date': (p) => (p.count === 1 ? 'wichtiges Datum' : 'wichtige Daten'),
	'archive.table.note': (p) => (p.count === 1 ? 'Notiz' : 'Notizen'),
	'archive.table.note_mention': (p) => (p.count === 1 ? 'Notiz-Erwähnung' : 'Notiz-Erwähnungen'),
	'archive.table.journal_entry': (p) => (p.count === 1 ? 'Tagebucheintrag' : 'Tagebucheinträge'),
	'archive.table.journal_mention': (p) =>
		p.count === 1 ? 'Tagebuch-Erwähnung' : 'Tagebuch-Erwähnungen',
	'archive.table.journal_immich_photo': (p) =>
		p.count === 1 ? 'Immich-Foto an einem Tagebucheintrag' : 'Immich-Fotos an Tagebucheinträgen',
	'archive.table.interaction': (p) => (p.count === 1 ? 'Kontakt' : 'Kontakte'),
	'archive.table.interaction_participant': (p) => (p.count === 1 ? 'Beteiligter' : 'Beteiligte'),
	'archive.table.gift': (p) => (p.count === 1 ? 'Geschenk' : 'Geschenke'),
	'archive.table.gift_stock_item': (p) =>
		p.count === 1 ? 'Eintrag im Vorrat' : 'Einträge im Vorrat',
	'archive.table.gift_occasion_person': (p) =>
		p.count === 1 ? 'Eintrag auf der Weihnachtsliste' : 'Einträge auf der Weihnachtsliste',
	'archive.table.todo': (p) => (p.count === 1 ? 'Todo' : 'Todos'),
	'archive.table.activity_idea': (p) =>
		p.count === 1 ? 'Unternehmungsidee' : 'Unternehmungsideen',
	'archive.table.photo': (p) => (p.count === 1 ? 'Foto' : 'Fotos'),
	'archive.table.tag': (p) => (p.count === 1 ? 'Schlagwort' : 'Schlagwörter'),
	'archive.table.contact_tag': (p) =>
		p.count === 1 ? 'beschlagwortete Person' : 'beschlagwortete Menschen',
	'archive.table.circle': (p) => (p.count === 1 ? 'Kreis' : 'Kreise'),
	'archive.table.circle_membership': (p) => (p.count === 1 ? 'Kreismitglied' : 'Kreismitglieder'),
	'archive.table.immich_link': (p) =>
		p.count === 1 ? 'Verknüpfung mit Immich' : 'Verknüpfungen mit Immich',
	'archive.table.activity_log': (p) => (p.count === 1 ? 'Protokolleintrag' : 'Protokolleinträge'),

	'archive.mention.noteMentions': 'Notiz-Erwähnungen',
	'archive.mention.journalMentions': 'Tagebuch-Erwähnungen',
	'archive.mention.journalSubjects': 'Personen gemeinsamer Momente',
	'archive.mention.touchpointParticipants': 'Kontakt-Beteiligte',

	'archive.warning.personWithoutName': 'Eine Person ohne Kennung oder Namen wurde ausgelassen.',
	'archive.warning.photoWithoutFile': 'Ein Foto ohne Datei wurde ausgelassen.',
	'archive.warning.photoBadPath': (p) =>
		`Ein Foto mit einem unbrauchbaren Dateipfad („${p.file}“) wurde ausgelassen.`,
	'archive.warning.pointedAtMissingPeople': (p) =>
		`Einige ${p.what} verwiesen auf Menschen, die das Archiv nicht enthält, und wurden ausgelassen.`,
	'archive.warning.contactFieldIncomplete':
		'Eine Kontaktangabe ohne Art oder Wert wurde ausgelassen.',
	'archive.warning.importantDateIncomplete':
		'Ein wichtiges Datum ohne Tag oder Art wurde ausgelassen.',
	'archive.warning.noteWithoutText': 'Eine Notiz ohne Text wurde ausgelassen.',
	'archive.warning.journalEntryIncomplete':
		'Ein Tagebucheintrag ohne Tag oder Text wurde ausgelassen.',
	'archive.warning.touchpointIncomplete': 'Ein Kontakt ohne Art oder Datum wurde ausgelassen.',
	'archive.warning.giftIncomplete':
		'Ein Geschenk ohne Namen, ohne bekannten Stand oder – verschenkt oder bekommen – ohne Tag wurde ausgelassen.',
	'archive.warning.giftGroupMissing':
		'Einige Ideen, die für mehrere Menschen zugleich notiert waren, haben ihre Verbindung verloren; jede wurde einzeln behalten.',
	'archive.warning.giftGroupEmpty':
		'Eine Idee für mehrere Menschen, von der keines ihrer Geschenke im Archiv blieb, wurde ausgelassen.',
	'archive.warning.stockItemIncomplete': 'Ein Stück im Vorrat ohne Namen wurde ausgelassen.',
	'archive.warning.stockItemMissing':
		'Einige Geschenke stammten aus einem Vorrat, der nicht mehr im Archiv ist; jedes wurde einzeln behalten.',
	'archive.warning.todoIncomplete': 'Ein Todo ohne Zeile wurde ausgelassen.',
	'archive.warning.planIncomplete': 'Eine Unternehmungsidee ohne Zeile wurde ausgelassen.',
	'archive.warning.tagWithoutName': 'Ein Schlagwort ohne Namen wurde ausgelassen.',
	'archive.warning.tagsNotInList':
		'Einige Schlagwörter an Menschen stehen nicht in der Schlagwortliste des Archivs und wurden ausgelassen.',
	'archive.warning.immichLinkIncomplete':
		'Eine Verknüpfung mit Immich ohne gültige Immich-Person wurde ausgelassen.',
	'archive.warning.immichIgnoreIncomplete':
		'Ein ignorierter Immich-Vorschlag ohne gültige Immich-Person wurde ausgelassen.',
	'archive.warning.immichPhotoIncomplete':
		'Ein Immich-Foto an einem Tagebucheintrag ohne gültiges Immich-Foto wurde ausgelassen.',
	'archive.warning.immichNameIgnoreIncomplete':
		'Ein unter Neu aus Immich ignoriertes Gesicht ohne gültige Immich-Person wurde ausgelassen.',
	'archive.warning.addressBookCardIncomplete':
		'Eine beantwortete Adressbuch-Karte ohne Adressbuch, ohne Schlüssel oder – verknüpft – ohne Menschen aus dem Archiv wurde ausgelassen.',
	'archive.warning.suggestionDismissalIncomplete':
		'Ein abgelehnter Vorschlag unbekannter Art oder ohne Beteiligte wurde ausgelassen.',
	'archive.warning.commandReceiptIncomplete':
		'Ein Eintrag über eine angewendete Änderung, den Stella nicht lesen kann, wurde ausgelassen.',
	'archive.warning.circleWithoutName': 'Ein Kreis ohne Namen wurde ausgelassen.',
	'archive.warning.circleMissingParent': (p) =>
		`„${p.name}“ lag in einem Kreis, den das Archiv nicht enthält; er wird für sich allein wiederhergestellt.`,
	'archive.warning.circleMemberMissing': (p) =>
		`Ein Mitglied von „${p.name}“ ist nicht im Archiv und wurde ausgelassen.`,
	'archive.warning.homeIncomplete':
		'Eine gemeinsame Adresse ohne Angabe oder ohne jemanden aus dem Archiv, der dort wohnt, wurde ausgelassen.',
	'archive.warning.homeMembersMissing':
		'Einige Menschen mit gemeinsamer Adresse sind nicht im Archiv; die Adresse wurde ohne sie wiederhergestellt.',
	'archive.warning.relationshipTypeWithoutName': 'Eine Beziehungsart ohne Namen wurde ausgelassen.',
	'archive.warning.relationshipMissingEnd':
		'Eine Beziehung, der ein Ende fehlt, wurde ausgelassen.',
	'archive.warning.relationshipsMissingPeople':
		'Einige Beziehungen verbanden Menschen, die das Archiv nicht enthält, und wurden ausgelassen.',
	'archive.warning.relationshipUnknownType':
		'Einige Beziehungen waren von einer Art, die dieses Stella nicht kennt, und wurden ausgelassen. Lege die Beziehungsart an und importiere erneut.',
	'archive.warning.relationshipTwinFolded':
		'Das Archiv enthielt dieselbe Beziehung von beiden Seiten; sie wurde einmal wiederhergestellt.',
	'archive.warning.relationshipToItself':
		'Eine Beziehung, die eine Person mit sich selbst verband, wurde ausgelassen.',

	'archive.warning.imagesMissing': (p) =>
		p.count === 1
			? 'Ein im Dokument genanntes Bild war nicht im Archiv; dieses Foto wird als fehlend angezeigt.'
			: `${p.count} im Dokument genannte Bilder waren nicht im Archiv; diese Fotos werden als fehlend angezeigt.`,
	'archive.warning.imagesNotStored': (p) =>
		p.count === 1
			? 'Ein Bild konnte hier nicht gespeichert werden – ist die Festplatte voll? Dieses Foto wird als fehlend angezeigt; importiere das Archiv erneut, sobald Platz ist.'
			: `${p.count} Bilder konnten hier nicht gespeichert werden – ist die Festplatte voll? Diese Fotos werden als fehlend angezeigt; importiere das Archiv erneut, sobald Platz ist.`,
	'archive.warning.rowsWithoutParent': (p) =>
		p.count === 1
			? `${p.what} wurde ausgelassen, weil das, wozu der Datensatz gehört, hier fehlt.`
			: `${p.what} wurden ausgelassen, weil das, wozu sie gehören, hier fehlt.`,
	'archive.warning.giftsConverted': (p) =>
		p.count === 1
			? 'Das Archiv enthielt ein Geschenk als Monica-Notiz oder als Kontakt der Art Geschenk; es steht jetzt als Geschenk auf der Geschenke-Karte.'
			: `Das Archiv enthielt Geschenke als Monica-Notizen oder als Kontakte der Art Geschenk; sie stehen jetzt als ${p.count} Geschenke auf den Geschenke-Karten.`,
	'archive.warning.otherBirthdaysKept': (p) =>
		p.count === 1
			? 'Eine Person hatte im Archiv einen anderen Geburtstag neben ihrem; er steht stumm bei ihren Daten als „Anderer Geburtstag“.'
			: `${p.count} Personen hatten im Archiv einen anderen Geburtstag neben ihrem; er steht jeweils stumm bei ihren Daten als „Anderer Geburtstag“.`,
	'archive.warning.birthdayRowNotTaken': (p) =>
		`${p.name} ist schon hier, darum wurde der Geburtstag aus dem Archiv nicht übernommen; der eigene bleibt.`,
	'archive.error.unusableFileName': (p) =>
		`Dieses Archiv enthält einen unbrauchbaren Dateinamen: „${p.name}“.`,
	'archive.error.notAnImage': (p) =>
		`Dieses Archiv enthält eine Datei, die kein JPEG-, PNG- oder WebP-Bild ist: „${p.name}“.`,
	'archive.error.noDocument': (p) =>
		`Dieses Archiv enthält kein ${p.document} und ist damit kein Stella-Archiv.`,
	'archive.restoredSummary': (p) =>
		`${p.people} aus einem Archiv von ${p.household} wiederhergestellt`,
	'archive.peopleCount': (p) => (p.count === 1 ? '1 Person' : `${p.count} Menschen`),

	'archive.error.notAnArchive': 'Diese Datei enthält kein Stella-Archiv.',
	'archive.error.noFormatLine':
		'Diese Datei ist kein Stella-Archiv – ihr fehlt die Zeile „format: stella-archive“.',
	'archive.error.noVersion': 'Dieses Archiv sagt nicht, welche Formatversion es hat.',
	'archive.error.newerVersion': (p) =>
		`Dieses Archiv wurde von einer neueren Stella-Version geschrieben (Format ${p.fileVersion}, diese liest ${p.reads}). Aktualisiere zuerst Stella.`,
	'archive.error.foreignHousehold': (p) =>
		`Dieses Archiv wurde auf diesem Server schon in einen anderen Haushalt eingelesen (${p.table} „${p.id}“) und kann hier nicht wiederhergestellt werden.`,
	'archive.error.badHeaderField': 'Das Archiv hat ein Kopffeld, das keine Zahl ist.',
	'archive.error.notATar': 'Diese Datei ist kein Archiv.',
	'archive.error.damaged':
		'Diese Datei ist kein Stella-Archiv – oder sie wurde bei der Übertragung beschädigt.',
	'archive.error.truncated': (p) => `Das Archiv endet mitten in „${p.name}“.`,
	'archive.error.unsupportedEntry': (p) =>
		`„${p.name}“ ist eine Art von Archiveintrag (Typ ${p.typeflag}), die dieser Leser nicht annimmt.`
};

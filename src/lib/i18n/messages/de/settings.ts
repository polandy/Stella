import type { SettingsMessages } from '../en/settings';

/** German for `messages/en/settings.ts`. */
export const settings: SettingsMessages = {
	'settings.title': 'Einstellungen',
	'settings.intro':
		'Deine Sprache und dein Konto, der Haushalt, die Datenwerkzeuge und dieses Gerät.',
	'settings.language.heading': 'Sprache',
	'settings.language.label': 'Sprache der Oberfläche',
	'settings.language.hint':
		'Stella spricht Deutsch und Englisch. Deine Wahl wird in deinem Profil gespeichert und gilt damit auf jedem Gerät, auf dem du dich anmeldest.',
	'settings.language.unsupported': 'Diese Sprache spricht Stella nicht.',
	'settings.self.heading': 'Du',
	'settings.self.label': 'Welche dieser Personen bist du',
	'settings.self.hint':
		'Sag Stella, welcher Eintrag du bist – dann weiß Stella, bei wem die Karte öffnet und welche Zeile du bist.',
	'settings.self.placeholder': 'Dich selbst über den Namen suchen',
	'settings.self.clear': 'Keine davon bin ich',
	'settings.self.saved': 'Gespeichert.',
	'settings.self.nobodyYet':
		'Noch ist niemand in Stella, also gibt es niemanden zum Auswählen. Füge dich selbst hinzu, dann bist du sofort verknüpft.',
	'settings.self.notListed': 'Noch nicht in der Liste?',
	'settings.self.addYourself': 'Dich selbst hinzufügen',
	'settings.household.heading': 'Haushalt',
	'settings.members.title': 'Mitglieder',
	'settings.members.blurb': 'Wer sich bei Stella anmeldet, und wie',
	'settings.members.intro': 'Alle, die sich bei Stella anmelden, und wie.',
	'settings.members.adminOnly':
		'Nur die Haushalts-Administration kann jemanden entfernen oder zurückholen.',
	'settings.members.you': 'Du',
	'settings.members.admin': 'Admin',
	'settings.members.signIn.password': 'Passwort',
	'settings.members.signIn.sso': 'Single Sign-on',
	'settings.members.signIn.both': 'Passwort und Single Sign-on',
	'settings.members.remove': 'Entfernen…',
	'settings.members.removeLabel': (p) => `${p.name} entfernen…`,
	'settings.members.confirm.heading': (p) => `${p.name} aus dem Haushalt entfernen?`,
	'settings.members.confirm.signOut': (p) =>
		`${p.name} kann sich nicht mehr anmelden. Jedes Gerät mit dieser Anmeldung wird jetzt abgemeldet, und die API-Tokens funktionieren nicht mehr.`,
	'settings.members.confirm.shared': (p) =>
		`Was ${p.name} geteilt hat, bleibt, unter diesem Namen. Du kannst jedes Stück davon weiterhin entfernen.`,
	'settings.members.confirm.private': (p) =>
		p.count === 1
			? `Der eine private Eintrag bleibt versiegelt: Niemand sieht ihn, auch du nicht. Holst du ${p.name} zurück, ist er wieder da.`
			: `Die ${p.count} privaten Einträge bleiben versiegelt: Niemand sieht sie, auch du nicht. Holst du ${p.name} zurück, sind sie wieder da.`,
	'settings.members.confirm.sso': (p) =>
		`${p.name} meldet sich per Single Sign-on an. Stella lässt diese Anmeldung ab jetzt nicht mehr zu. Entferne ${p.name} am besten auch aus der Gruppe bei deinem Anmeldedienst.`,
	'settings.members.confirm.lastAdmin': (p) =>
		`${p.name} ist die einzige Person in der Administration, die sich mit Passwort anmelden kann. Ohne ${p.name} sperrt ein Ausfall deines Anmeldedienstes alle aus.`,
	'settings.members.confirm.submit': (p) => `${p.name} entfernen`,
	'settings.members.confirm.keep': (p) => `${p.name} behalten`,
	'settings.members.removed': (p) => `${p.name} entfernt`,
	'settings.members.former': 'Ehemalige Mitglieder',
	'settings.members.removedOn': (p) => `Entfernt am ${p.date}`,
	'settings.members.restore': 'Zurückholen…',
	'settings.members.restoreLabel': (p) => `${p.name} zurückholen…`,
	'settings.members.restoreConfirm.heading': (p) => `${p.name} in den Haushalt zurückholen?`,
	'settings.members.restoreConfirm.signIn.password': (p) =>
		`${p.name} kann sich sofort wieder anmelden, mit dem bisherigen Passwort.`,
	'settings.members.restoreConfirm.signIn.sso': (p) =>
		`${p.name} kann sich sofort wieder anmelden, per Single Sign-on.`,
	'settings.members.restoreConfirm.signIn.both': (p) =>
		`${p.name} kann sich sofort wieder anmelden, mit dem bisherigen Passwort oder per Single Sign-on.`,
	'settings.members.restoreConfirm.signIn.none': (p) =>
		`${p.name} kann sich sofort wieder anmelden.`,
	'settings.members.restoreConfirm.fresh':
		'Die Geräte bleiben abgemeldet, und die alten API-Tokens bleiben ungültig.',
	'settings.members.restoreConfirm.private': (p) =>
		p.count === 1
			? `Der eine private Eintrag ist für ${p.name} wieder sichtbar.`
			: `Die ${p.count} privaten Einträge sind für ${p.name} wieder sichtbar.`,
	'settings.members.restoreConfirm.sso': (p) =>
		`Falls du ${p.name} bei deinem Anmeldedienst aus der Gruppe entfernt hast, nimm ${p.name} dort wieder auf.`,
	'settings.members.restoreConfirm.submit': (p) => `${p.name} zurückholen`,
	'settings.members.restored': (p) => `${p.name} zurückgeholt`,
	'settings.members.invite.heading': 'Jemanden einladen',
	'settings.members.invite.blurb':
		'Erzeuge einen Link, mit dem eine Person ein Konto mit Passwort anlegen kann. Er gilt einmal und läuft nach sieben Tagen ab.',
	'settings.members.invite.create': 'Einladungslink erzeugen',
	'settings.members.invite.linkLabel': 'Einladungslink',
	'settings.members.invite.linkNote': (p) =>
		`Schick ihn jetzt weiter: Er wird nur hier und nur einmal angezeigt. Gültig bis ${p.date}.`,
	'settings.members.invite.copy': 'Link kopieren',
	'settings.members.invite.copied': 'Link kopiert',
	'settings.members.invite.open': 'Offene Einladungen',
	'settings.members.invite.openItem': (p) => `Von ${p.by}, gültig bis ${p.date}`,
	'settings.members.invite.revoke': 'Widerrufen',
	'settings.members.invite.revoked': 'Einladung widerrufen',
	'settings.data.heading': 'Daten',
	'settings.data.importPeople': 'Menschen importieren',
	'settings.data.importPeopleBlurb':
		'Hol deine Menschen, Beziehungen, Notizen und Fotos aus einem Monica-Export herüber – oder Kontakte aus einer vCard.',
	'settings.data.download': 'Archiv herunterladen',
	'settings.data.downloadBlurb':
		'Alles, was der Haushalt hat, als eine lesbare Textdatei mit den Fotos daneben – dir gehörend und mit allem lesbar. Sie enthält auch die privaten Einträge aller Mitglieder, bewahre die Datei sicher auf.',
	'settings.data.restore': 'Aus einem Archiv wiederherstellen',
	'settings.data.restoreBlurb':
		'Ein Stella-Archiv wieder einlesen. Was dieser Haushalt schon hat, bleibt unangetastet.',
	'settings.data.relationshipTypes': 'Beziehungsarten',
	'settings.data.relationshipTypesBlurb':
		'Benenne die Arten von Verbindungen, die dein Haushalt festhält – über die hinaus, die Stella mitbringt.',
	'settings.data.tidy': 'Foto-Dateien aufräumen',
	'settings.data.tidyBlurb':
		'Löscht Foto-Dateien, auf die kein Eintrag zeigt, und listet Einträge, deren Datei fehlt.',
	'settings.data.tidyResult': (p: { removed: number; missing: number }) =>
		`${p.removed} unbenutzte Dateien gelöscht, ${p.missing} Einträge ohne Datei.`,
	'settings.data.tidyHeld':
		'Nichts gelöscht: kein Eintrag nennt eine Foto-Datei, das sieht nach der falschen Datenbank aus.',
	'settings.data.tidyMissing': (p: { keys: string }) =>
		`Fehlen, aus einer Sicherung zurückspielen: ${p.keys}`,
	'settings.data.adminOnly':
		'Import, Sicherungen und die Beziehungsarten sind der Haushalts-Administration vorbehalten.',
	'settings.quality.heading': 'Datenqualität',
	'settings.firstNameOnly.pageTitle': 'Nur Vorname · Stella',
	'settings.firstNameOnly.title': 'Nur mit Vornamen bekannt',
	'settings.firstNameOnly.blurb':
		'Alle, von denen nur der Vorname bekannt ist und sonst nichts, um sie zu unterscheiden.',
	'settings.firstNameOnly.intro':
		'Nur ein Vorname – kein Nachname, keine Beschreibung, kein Ort oder Datum des Kennenlernens. Ergänze, woran du sie jeweils erkennst. Zum Zusammenführen oder Archivieren öffne die Person.',
	'settings.firstNameOnly.knowThemBy': (p) => `Woran erkennst du ${p.name}?`,
	'settings.firstNameOnly.empty.title': 'Alle sind unterscheidbar',
	'settings.firstNameOnly.empty.hint': 'Niemand mehr, von dem nur der Vorname bekannt ist.',
	'settings.sameAddress.pageTitle': 'Gleiche Adresse · Stella',
	'settings.sameAddress.title': 'Gleiche Adresse',
	'settings.sameAddress.blurb':
		'Wer an derselben Adresse wohnt, aber noch kein gemeinsames Zuhause hat.',
	'settings.sameAddress.intro':
		'Personen, deren eigene Adresszeilen dasselbe sagen – Gross- und Kleinschreibung, Leer- und Satzzeichen ausgenommen. Ein Zuhause hält eine Adresse für alle – ein Umzug ändert sie einmal.',
	'settings.sameAddress.idle': 'Noch nichts geprüft',
	'settings.sameAddress.idleHint':
		'Die Prüfung vergleicht die Adresszeilen aller. Von sich aus ändert sie nichts.',
	'settings.sameAddress.check': 'Adressen prüfen',
	'settings.sameAddress.openCount': (p) => `${p.count} offen`,
	'settings.sameAddress.homeOf': (p) => `Zuhause von ${p.names}`,
	'settings.sameAddress.joinHint': 'Sie ziehen ein, und ihre eigene Kopie der Zeile verschwindet.',
	'settings.sameAddress.makeHome': 'Ein Zuhause machen',
	'settings.sameAddress.joinHome': 'Einziehen',
	'settings.sameAddress.notSame': 'Nicht dieselbe',
	'settings.sameAddress.madeHome': (p) => `${p.names} wohnen jetzt in einem Zuhause`,
	'settings.sameAddress.joined': (p) => `${p.names} eingezogen`,
	'settings.sameAddress.notSameDone': 'Nicht dieselbe – die Prüfung fragt nicht mehr',
	'settings.sameAddress.done': 'Alles geprüft',
	'settings.sameAddress.doneHint':
		'Jede gleiche Adresse ist jetzt ein Zuhause oder als nicht dieselbe markiert.',
	'settings.sameAddress.declined': (p) => `Nicht dieselbe (${p.count})`,
	'settings.sameAddress.askAgain': 'Wieder fragen',
	'settings.sameAddress.signIn': 'Antworten warten, bis du dich neu angemeldet hast.',
	'settings.sameAddress.offline': 'Offline – Antworten warten auf eine Verbindung.',
	'settings.relationships.title': 'Beziehungen prüfen',
	'settings.relationships.intro':
		'Stella geht alle Personen durch, die du sehen kannst, und zeigt die Familienverbindungen, die sich aus dem Eingetragenen ergeben. Gespeichert wird erst, was du übernimmst.',
	'settings.relationships.blurb':
		'Den ganzen Haushalt auf einmal durchgehen, statt Profil für Profil.',
	'settings.relationships.idle': 'Noch nichts geprüft',
	'settings.relationships.idleHint':
		'Es läuft keine Regel, bevor du fragst. Bei einem grossen Haushalt dauert das einen Moment.',
	'settings.relationships.check': 'Alle Beziehungen prüfen',
	'settings.relationships.checkAgain': 'Erneut prüfen',
	'settings.relationships.nothing':
		'Nichts Offenes. Stella findet in deinem Haushalt nichts, was nicht schon eingetragen ist.',
	'settings.relationships.openAcross': (p) =>
		`${p.claims} offen bei ${p.people === 1 ? '1 Person' : `${p.people} Personen`}`,
	'settings.relationships.peopleRange': (p) => `Personen ${p.from}–${p.to} von ${p.total}`,
	'settings.relationships.answerRange': (p) => `Antworten ${p.from}–${p.to} von ${p.total}`,
	'settings.relationships.nextPeople': (p) => `Nächste ${p.count} Personen`,
	'settings.relationships.previousPeople': (p) => `Vorherige ${p.count} Personen`,
	'settings.relationships.nextPage': 'Weiter',
	'settings.relationships.previousPage': 'Zurück',
	'settings.relationships.moreForPerson': (p) => `${p.count} weitere für ${p.name}`,
	'settings.relationships.openAll': (p) => `Alle ${p.count} öffnen`,
	'settings.relationships.findPerson': 'Person suchen',
	'settings.relationships.searchSubmit': 'Suchen',
	'settings.relationships.clearSearch': 'Zurücksetzen',
	'settings.relationships.noMatch': (p) => `Zu „${p.query}“ ist nichts offen.`,
	'settings.relationships.declinedLog': (p) =>
		p.count === 1 ? '1 abgelehnter Vorschlag' : `${p.count} abgelehnte Vorschläge`,
	'settings.relationships.declinedHeading': 'Abgelehnte Vorschläge',
	'settings.relationships.declinedBlurb':
		'Wozu jemand in diesem Haushalt Nein gesagt hat. Wieder anbieten stellt den Vorschlag zurück in die Liste.',
	'settings.relationships.backToList': 'Zurück zur Liste',
	'settings.account.heading': 'Konto',
	'settings.about.heading': 'Über Stella',
	'settings.about.version': (p: { version: string }) => `Stella ${p.version}`,
	'settings.about.checking': 'Suche nach einer neueren Version …',
	'settings.about.badge': 'Neu',
	'settings.about.available': (p: { version: string }) => `${p.version} ist verfügbar`,
	'settings.about.releaseNotes': 'Release Notes',
	'settings.about.current': 'Das ist die neueste Version.',
	'settings.about.unreachable':
		'GitHub war nicht erreichbar, es kann also eine neuere Version geben.',
	'settings.about.unreachableSince': (p: { when: string }) => `Zuletzt geprüft: ${p.when}.`,
	'settings.api.heading': 'API',
	'settings.api.title': 'API-Tokens',
	'settings.api.blurb':
		'Lass ein Skript oder einen Assistenten Menschen für dich erfassen – etwa aus einer Klassenliste.',
	'settings.apiTokens.intro':
		'Mit einem Token handelt ein Skript über Stellas API in deinem Namen: Es findet und erfasst genau das, was du könntest, und nicht mehr. Behandle es wie ein Passwort.',
	'settings.apiTokens.create': 'Neues Token',
	'settings.apiTokens.name': 'Wofür ist es?',
	'settings.apiTokens.namePlaceholder': 'Import Klassenliste',
	'settings.apiTokens.lifetime': 'Gültig für',
	'settings.apiTokens.days': (p) => `${p.count} Tage`,
	'settings.apiTokens.access': 'Was darf es?',
	'settings.apiTokens.accessRead': 'Nur lesen',
	'settings.apiTokens.accessReadHint': 'Findet und liest, was du könntest, und ändert nichts.',
	'settings.apiTokens.accessFull': 'Lesen und schreiben',
	'settings.apiTokens.accessFullHint':
		'Ändert auch Einträge, in deinem Namen: Ein Chat-Programm schlägt jede Änderung vor und bestätigt sie in einem zweiten Aufruf. Stella kann nicht prüfen, ob es dir den Vorschlag vor dem Bestätigen gezeigt hat.',
	'settings.apiTokens.cloudNote':
		'Ein Chat-Programm, das in der Cloud läuft, schickt, was es aus deinem Haushalt liest, aus dem Haus.',
	'settings.apiTokens.submit': 'Token erstellen',
	'settings.apiTokens.createdHeading': 'Kopiere dein Token jetzt',
	'settings.apiTokens.createdHint':
		'Stella speichert nur einen Fingerabdruck davon und kann es nicht noch einmal zeigen. Geht es verloren, widerrufe es und erstelle ein neues.',
	'settings.apiTokens.usage': 'Schicke es bei jeder Anfrage mit:',
	'settings.apiTokens.mcp': 'Ein Chat-Programm, das MCP spricht, verbindet sich mit:',
	'settings.apiTokens.copy': 'Kopieren',
	'settings.apiTokens.copied': 'Kopiert',
	'settings.apiTokens.copyFailed': 'Markieren und kopieren',
	'settings.apiTokens.yours': 'Deine Tokens',
	'settings.apiTokens.none': 'Du hast keine Tokens.',
	'settings.apiTokens.validUntil': (p) => `Gültig bis ${p.date}`,
	'settings.apiTokens.expired': (p) => `Abgelaufen am ${p.date}`,
	'settings.apiTokens.lastUsed': (p) => `zuletzt benutzt ${p.date}`,
	'settings.apiTokens.neverUsed': 'nie benutzt',
	'settings.apiTokens.revoke': 'Widerrufen',
	'settings.apiTokens.revokeLabel': (p) => `„${p.name}“ widerrufen`,
	'settings.apiTokens.revoked': 'Token widerrufen. Skripte damit können sich nicht mehr anmelden.',
	'settings.apiTokens.notFound': 'Dieses Token gibt es schon nicht mehr.',
	'settings.about.off':
		'Stella sucht nicht nach neuen Versionen. Mit UPDATE_CHECK=true schaltest du die Suche ein.',
	// *Settings → Calendar* (docs/dev/02 §2.13.4): the member's dates as a subscribed calendar.
	'settings.calendar.heading': 'Kalender',
	'settings.calendar.title': 'Kalender',
	'settings.calendar.blurb': 'Geburtstage, Jahrestage und Todos im eigenen Kalender deines Handys.',
	'settings.calendar.intro':
		'Geburtstage, Jahrestage, deine anderen Daten und deine Todos im eigenen Kalender deines Handys. Ans Erinnern denkt der Kalender.',
	'settings.calendar.what': (p: { toggle: string; comingUp: string }): string =>
		`Jedes Datum mit „${p.toggle}“, von allen, die du sehen kannst – dieselben Daten wie unter ${p.comingUp}, das ganze Jahr – und jedes offene Todo mit Tag, an seinem Tag, bis es abgehakt ist. Private Personen und private Todos nur in deinem eigenen Kalender.`,
	'settings.calendar.create': 'Kalender-Link erstellen',
	'settings.calendar.createdHeading': 'Dein Kalender-Link',
	'settings.calendar.createdHint':
		'Kopiere ihn jetzt – er wird nur dieses eine Mal gezeigt. Wer den Link hat, kann diese Daten lesen, also behalte ihn für dich.',
	'settings.calendar.copy': 'Kopieren',
	'settings.calendar.copied': 'Kopiert',
	'settings.calendar.copyFailed': 'Markieren und kopieren',
	'settings.calendar.addTo': 'Hinzufügen zu',
	'settings.calendar.app.google': 'Google Kalender',
	'settings.calendar.app.ios': 'iPhone',
	'settings.calendar.app.other': 'Andere',
	'settings.calendar.steps.google.1':
		'Am Computer Google Kalender öffnen → Weitere Kalender → + → Per URL.',
	'settings.calendar.steps.google.2':
		'Link einfügen und hinzufügen. Auf dem Handy erscheint er etwas später.',
	'settings.calendar.steps.google.3':
		'Die Erinnerungen in den Einstellungen des Kalenders festlegen (z. B. 1 Tag vorher).',
	'settings.calendar.steps.ios.1':
		'Einstellungen → Kalender → Accounts → Account hinzufügen → Andere.',
	'settings.calendar.steps.ios.2': 'Kalenderabo hinzufügen, Link einfügen, Weiter, Sichern.',
	'settings.calendar.steps.ios.3': 'Hinweise: Kalender → Standardhinweise → Ganztägige Ereignisse.',
	'settings.calendar.steps.other.1': 'Thunderbird: Neuer Kalender → Im Netzwerk → Link einfügen.',
	'settings.calendar.steps.other.2':
		'Android ohne Google: die App ICSx⁵ → + → Link einfügen; ohne Anmeldung.',
	'settings.calendar.steps.other.3': 'Erinnerungen stellst du in dieser App ein, je Kalender.',
	'settings.calendar.done': 'Fertig',
	'settings.calendar.yours': 'Dein Link',
	'settings.calendar.link': 'Kalender-Link',
	'settings.calendar.created': (p: { date: string }): string => `Erstellt am ${p.date}`,
	'settings.calendar.lastFetched': (p: { date: string }): string =>
		`zuletzt abgerufen am ${p.date}`,
	'settings.calendar.notFetched': 'noch nicht abgerufen',
	'settings.calendar.replace': 'Neuen Link erstellen …',
	'settings.calendar.revoke': 'Widerrufen …',
	'settings.calendar.lost':
		'Link verloren? Erstelle einen neuen – der alte funktioniert dann nicht mehr.',
	'settings.calendar.confirmReplace.heading': 'Link ersetzen?',
	'settings.calendar.confirmReplace.body':
		'Kalender, die den alten Link abonniert haben, werden nicht mehr aktualisiert. Den neuen fügst du auf jedem Gerät einmal hinzu.',
	'settings.calendar.confirmReplace.submit': 'Neuen Link erstellen',
	'settings.calendar.confirmRevoke.heading': 'Kalender-Link widerrufen?',
	'settings.calendar.confirmRevoke.body':
		'Er funktioniert sofort nirgends mehr. Der Kalender auf deinem Handy behält, was er zuletzt abgerufen hat, bis du ihn dort entfernst.',
	'settings.calendar.confirmRevoke.submit': 'Widerrufen',
	'settings.calendar.keep': 'Behalten',
	'settings.calendar.revoked': 'Kalender-Link widerrufen.'
};

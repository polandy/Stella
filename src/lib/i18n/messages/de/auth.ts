import type { AuthMessages } from '../en/auth';

/** German for `messages/en/auth.ts`. */
export const auth: AuthMessages = {
	'auth.signIn': 'Anmelden',
	'auth.signInTitle': 'Anmelden · Stella',
	'auth.signInWithSso': 'Mit SSO anmelden',
	'auth.or': 'oder',
	'auth.email': 'E-Mail',
	'auth.password': 'Passwort',
	'auth.signedOut': 'Du bist abgemeldet.',
	'auth.sessionEnded.notSaved':
		'Nicht gespeichert: du bist abgemeldet. Melde dich an und speichere erneut.',
	'auth.sessionEnded.signIn': 'Anmelden',
	'auth.signInAsDemo': 'Als Demo-Benutzer anmelden',
	'auth.demoHint': (p) => `Demodaten sind aktiv (SEED_DEMO). ${p.email}`,
	'auth.invalidInput': 'Bitte gib eine gültige E-Mail-Adresse und ein Passwort ein.',
	'auth.invalidCredentials': 'E-Mail-Adresse oder Passwort stimmt nicht.',
	'auth.tooManyAttempts':
		'Zu viele fehlgeschlagene Versuche. Bitte warte ein paar Minuten und versuche es erneut.',
	'auth.sso.failed': 'Die Single-Sign-on-Anmeldung ist fehlgeschlagen. Bitte versuche es erneut.',
	'auth.sso.notAuthorized': 'Dein Konto darf sich hier nicht anmelden.',
	'auth.sso.removed':
		'Dein Zugang zu diesem Haushalt wurde entfernt. Frag jemanden aus der Haushalts-Administration.',
	'auth.sso.noAccount':
		'Für dich gibt es noch kein Konto. Bitte eine Administratorin oder einen Administrator um eine Einladung.',
	'auth.sso.linked':
		'Du meldest dich jetzt mit SSO an. Alte Passwörter, angemeldete Geräte, API-Tokens und Kalender-Links dieses Kontos wurden entfernt.',
	'auth.invite.title': 'Beitreten · Stella',
	'auth.invite.heading': 'Dem Haushalt beitreten',
	'auth.invite.intro': 'Du wurdest eingeladen. Lege dein Konto an, um beizutreten.',
	'auth.invite.submit': 'Konto anlegen',
	'auth.invite.unusable':
		'Diese Einladung kann nicht mehr verwendet werden. Bitte um einen neuen Link.',
	'auth.invite.emailTaken': 'Für diese E-Mail-Adresse gibt es schon ein Konto.',
	'auth.invite.unusableHeading': 'Dieser Link funktioniert nicht',
	'auth.invite.expired':
		'Diese Einladung ist abgelaufen. Bitte die Administration um einen neuen Link.',
	'auth.invite.used': 'Diese Einladung wurde schon verwendet.',
	'auth.invite.unknown':
		'Diese Einladung gibt es nicht oder sie wurde widerrufen. Bitte die Administration um einen neuen Link.',
	'auth.invite.toSignIn': 'Zur Anmeldung',
	'auth.shell.tagline': 'Die Menschen in deinem Leben – gemeinsam in Erinnerung behalten.',
	'auth.shell.blurb':
		'Ein ruhiger Ort für alles, was eine Familie über die Menschen um sie herum weiß. Einmal aufgeschrieben, von euch allen bewahrt, von niemandem sonst gesehen.',
	'auth.shell.footer': 'Selbst gehostet · deine Hardware · keine Telemetrie',
	'auth.setup.title': 'Einrichten · Stella',
	'auth.setup.heading': 'Willkommen bei Stella',
	'auth.setup.intro': 'Lege deinen Haushalt und dein Administrator-Konto an, um loszulegen.',
	'auth.setup.householdName': 'Name des Haushalts',
	'auth.setup.yourName': 'Dein Name',
	'auth.setup.submit': 'Haushalt anlegen',
	'auth.setup.needHousehold': 'Bitte gib deinem Haushalt einen Namen.',
	'auth.setup.needName': 'Bitte gib deinen Namen ein.',
	'auth.setup.needEmail': 'Bitte gib eine gültige E-Mail-Adresse ein.',
	'auth.setup.needPassword': 'Verwende mindestens 8 Zeichen.',
	'auth.setup.passwordTooLong': 'Verwende höchstens 128 Zeichen.',
	'auth.setup.invalidInput': 'Ungültige Eingabe.',
	'auth.setup.setupToken': 'Einrichtungs-Token',
	'auth.setup.badToken': 'Das Einrichtungs-Token fehlt oder ist falsch.',
	'auth.setup.alreadyDone': 'Die Einrichtung ist bereits abgeschlossen.'
};

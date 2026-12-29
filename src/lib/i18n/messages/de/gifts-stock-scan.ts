import type { GiftsStockScanMessages } from '../en/gifts-stock-scan';

/** German for `messages/en/gifts-stock-scan.ts`. */
export const giftsStockScan: GiftsStockScanMessages = {
	'gifts.stock.scan.title': 'Code scannen',
	'gifts.stock.scan.hold': 'Halte den Strichcode in den Rahmen',
	'gifts.stock.scan.looking': 'Sucht einen Strichcode …',
	'gifts.stock.scan.keptHere': 'Es wird kein Bild gespeichert oder verschickt.',
	'gifts.stock.scan.typeIt': 'Code tippen',
	'gifts.stock.scan.fromPicture': 'Aus einem Bild lesen',
	'gifts.stock.scan.noCode': 'In diesem Bild ist kein Strichcode zu finden.',
	'gifts.stock.scan.code': 'Code (EAN)',
	'gifts.stock.scan.lookUp': 'Nachschlagen',
	'gifts.stock.scan.denied': 'Stella darf die Kamera nicht benutzen.',
	'gifts.stock.scan.denied.hint':
		'Erlaube sie in den Einstellungen des Browsers oder tippe den Code.',
	'gifts.stock.scan.missing': 'Dieses Gerät hat keine Kamera.',
	'gifts.stock.scan.missing.hint': 'Tippe den Code.',
	'gifts.stock.scan.busy': 'Eine andere App benutzt die Kamera.',
	'gifts.stock.scan.busy.hint': 'Schließe sie oder tippe den Code.',
	'gifts.stock.scan.failed': 'Der Scanner ließ sich nicht laden.',
	'gifts.stock.scan.failed.hint': 'Tippe den Code.',
	'gifts.stock.scan.addNext': 'In den Vorrat · weiter scannen',
	'gifts.stock.scan.countNext': 'Einen dazuzählen · weiter scannen',
	'gifts.stock.scan.keepNext': 'Merken · weiter scannen',
	'gifts.stock.scan.has': (p) =>
		[`${p.count} gekauft`, `${p.free} frei`, p.storedAt].filter(Boolean).join(' · '),
	'gifts.stock.scan.makes': (p) => `Dann sind es ${p.count}.`,
	'gifts.stock.scan.unknown': 'Zu diesem Code ist nichts bekannt.',
	'gifts.stock.scan.name': 'Was ist es?',
	'gifts.stock.scan.nameLater': 'Name folgt',
	'gifts.stock.scan.offline':
		'Keine Verbindung: Stella merkt sich die Codes; schlage die Namen später nach.',
	'gifts.stock.scan.recent': (p) => `Gerade erfasst · ${p.count} · zuletzt: ${p.title}`,
	'gifts.stock.scan.done': 'Fertig'
};

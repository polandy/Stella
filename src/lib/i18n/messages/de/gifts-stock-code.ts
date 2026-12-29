import type { GiftsStockCodeMessages } from '../en/gifts-stock-code';

/** German for `messages/en/gifts-stock-code.ts`. */
export const giftsStockCode: GiftsStockCodeMessages = {
	'gifts.stock.raised': (p) =>
		`${p.count === 1 ? 'Noch eins' : `${p.count} weitere`} von „${p.title}“${p.place ? ` · ${p.place}` : ''}`,
	'gifts.stock.picture.label': 'Bild',
	'gifts.stock.picture.hint': 'Klein, nur zum Wiedererkennen.',
	'gifts.stock.picture.photo': 'Foto',
	'gifts.stock.picture.choose': 'Bild wählen',
	'gifts.stock.picture.own': 'Eigenes Bild',
	'gifts.stock.picture.remove': 'Bild entfernen',
	'gifts.stock.picture.alt': (p) => `Bild von ${p.title}`,
	'gifts.stock.code.label': 'Code (EAN), wenn du ihn tippen willst',
	'gifts.stock.code.hint': 'Die Nummer unter dem Strichcode. Stella schlägt dann den Namen nach.',
	'gifts.stock.code.looking': 'Schlägt nach …',
	'gifts.stock.code.found': (p) => `Gefunden: ${p.source}`,
	'gifts.stock.code.source.dnb': 'Deutsche Nationalbibliothek',
	'gifts.stock.code.source.upcitemdb': 'UPCitemdb',
	'gifts.stock.code.source.demo': 'Demo',
	'gifts.stock.code.withDescription': 'mit Beschreibung',
	'gifts.stock.code.inStock': (p) => `Schon im Vorrat: ${p.count} gekauft · ${p.free} frei`,
	'gifts.stock.code.unknown':
		'Zu diesem Code ist nichts bekannt. Gib einen Namen ein, oder speichere und benenne es später.',
	'gifts.stock.code.later': 'Keine Verbindung: Speichere jetzt und schlage den Namen später nach.',
	'gifts.stock.code.byHand':
		'Tippe den Namen; das Nachschlagen ist auf dieser Stella ausgeschaltet.',
	'gifts.stock.code.edit': 'Der Code dieses Artikels. Ändern schlägt nichts nach.',
	'gifts.stock.code.countOne': 'Einen dazuzählen',
	'gifts.stock.code.suggested': 'Vorschlag aus dem Nachschlagen',
	'gifts.stock.code.leftOut': 'Vorschlag weggelassen',
	'gifts.stock.code.dropPicture': 'Bild weglassen',
	'gifts.stock.code.useSuggestion': 'Vorschlag nehmen',
	'gifts.stock.code.fromLookup': 'aus dem Nachschlagen',
	'gifts.stock.code.emptied': 'Vorschlag geleert',
	'gifts.stock.name.missing': 'Name fehlt',
	'gifts.stock.name.count': (p) => `${p.count} ohne Namen`,
	'gifts.stock.name.why': 'Gescannt ohne Verbindung oder nicht gefunden.',
	'gifts.stock.name.lookUp': 'Namen nachschlagen',
	'gifts.stock.name.answer': (p) => `${p.named} benannt, ${p.left} noch ohne Namen`,
	'gifts.stock.name.all': 'Alle benannt'
};

/** Which accepted export a reading came from. */
export type ImportSource = 'sql' | 'json' | 'vcard';

/** Monica's two exports share one prefix; a vCard must never be mistaken for a re-run of a Monica import. */
export const sourcePrefix = (source: ImportSource): string =>
	source === 'vcard' ? 'vcard' : 'monica';

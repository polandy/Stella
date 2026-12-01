import { phrase } from '../../../i18n/phrase';
import { MonicaJsonError, readMonicaJsonExport } from './monica/json-export';
import { readMonicaExport, type SourceExport } from './monica/monica-export';
import type { ImportSource } from './source';
import { parseSqlDump } from './monica/sql-dump';
import { readVCard, VCardError } from './vcard';

// The format is read from the file, not asked for: Monica's JSON is one object, a vCard opens with BEGIN:VCARD, a dump with SQL statements.

/** The format a file is, decided by its first meaningful characters. */
export function detectImportFormat(text: string): ImportSource {
	const start = text.trimStart();
	if (start.startsWith('{')) return 'json';
	if (start.slice(0, 11).toUpperCase() === 'BEGIN:VCARD') return 'vcard';
	return 'sql';
}

/** A contacts CSV (Google's or Outlook's): a header row of comma-separated column names, which a dump's first line never is. */
const CSV_HEADER = /^[^,\n]*name[^,\n]*(,[^,\n]*){2,}$/i;

const looksLikeContactsCsv = (text: string): boolean =>
	CSV_HEADER.test(text.trimStart().split(/\r?\n/, 1)[0] ?? '');

/** Read any accepted export into the one typed view the mapping works on. */
export function readImportFile(text: string): SourceExport {
	switch (detectImportFormat(text)) {
		case 'sql':
			// Not read, but named: told it is no dump, the member would not know to pick vCard.
			if (looksLikeContactsCsv(text)) throw new VCardError(phrase('import.error.contactsCsv'));
			return readMonicaExport(parseSqlDump(text));
		case 'vcard':
			return readVCard(text);
		case 'json': {
			let parsed: unknown;
			try {
				parsed = JSON.parse(text);
			} catch {
				throw new MonicaJsonError(phrase('import.error.notJson'));
			}
			return readMonicaJsonExport(parsed);
		}
	}
}

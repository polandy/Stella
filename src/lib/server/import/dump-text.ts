import { phrase } from '../../i18n/phrase';
import { SqlDumpError } from '../domain/import/monica/sql-dump';
import { BodyTooLargeError, readCapped } from '../http/read-capped';

// Plain or gzipped (docs/dev/02 §2.16); a gzip inflates as a stream refused past the cap, so a small bomb never reaches gigabytes in memory.

const GZIP_MAGIC = [0x1f, 0x8b];

export async function dumpTextOf(file: Blob, maxBytes: number): Promise<string> {
	const tooLarge = () => new SqlDumpError(phrase('import.error.tooLarge'));
	if (file.size > maxBytes) throw tooLarge();

	const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
	const gzipped = head[0] === GZIP_MAGIC[0] && head[1] === GZIP_MAGIC[1];
	const body = gzipped ? file.stream().pipeThrough(new DecompressionStream('gzip')) : file.stream();
	try {
		return new TextDecoder().decode(await readCapped(new Response(body), maxBytes));
	} catch (err) {
		if (err instanceof BodyTooLargeError) throw tooLarge();
		throw err;
	}
}

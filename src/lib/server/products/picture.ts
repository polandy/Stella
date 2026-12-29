import dns from 'node:dns/promises';
import { sniffImageMime } from '../domain/media/avatars';
import { readCapped } from '../http/read-capped';
import { isPublicAddress, pictureAddress } from './public-address';

// Loads a picture a product catalogue names, as hostile input: only from public hosts, capped, and always re-encoded.

const MAX_ADDRESSES = 3;
const MAX_REDIRECTS = 2;
const REDIRECTS = [301, 302, 303, 307, 308];
const CALL_MS = 4_000;
const REQUEST_MS = 2_500;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_PIXELS = 3000 * 3000;
const EDGE = 320;
const MAX_RESULT_BYTES = 100_000;

/** What the fetcher is built from; all but the version are overridable for tests. */
export interface PictureFetcherOptions {
	/** So the request identifies itself. */
	version: string;
	fetch?: typeof globalThis.fetch;
	/** The IPv4 addresses of a host. */
	resolve?: (host: string) => Promise<string[]>;
	/** Makes the one clock of a call, lookups and redirects included. */
	signal?: () => AbortSignal;
}

async function resolveIpv4(host: string): Promise<string[]> {
	return (await dns.lookup(host, { family: 4, all: true })).map(({ address }) => address);
}

/** The bytes as a small JPEG without metadata, or null; throws when they cannot be decoded. */
async function shrink(bytes: Uint8Array): Promise<Uint8Array | null> {
	if (sniffImageMime(bytes) === null) return null;
	const jpeg = await new Bun.Image(bytes, { maxPixels: MAX_PIXELS })
		.resize(EDGE, EDGE, { fit: 'inside', withoutEnlargement: true })
		.jpeg({ quality: 80 })
		.bytes();
	return jpeg.length > MAX_RESULT_BYTES ? null : jpeg;
}

/** Loads the first picture the addresses yield; any failure is null, never a throw. */
export function createPictureFetcher({
	version,
	fetch = globalThis.fetch,
	resolve = resolveIpv4,
	signal = () => AbortSignal.timeout(CALL_MS)
}: PictureFetcherOptions): (addresses: readonly string[]) => Promise<Uint8Array | null> {
	/** The answer of the address, or null when its host is not wholly public. */
	async function ask(address: URL, clock: AbortSignal): Promise<Response | null> {
		clock.throwIfAborted();
		const host = address.hostname;
		const ips = await resolve(host);
		clock.throwIfAborted();
		if (ips.length === 0 || !ips.every(isPublicAddress)) return null;
		// To the checked address itself, so a second DNS answer cannot swap the target.
		return fetch(`https://${ips[0]}${address.pathname}${address.search}`, {
			headers: { host, 'user-agent': `Stella/${version}`, accept: 'image/*' },
			redirect: 'manual',
			tls: { serverName: host },
			signal: AbortSignal.any([clock, AbortSignal.timeout(REQUEST_MS)])
		});
	}

	async function load(raw: string, clock: AbortSignal): Promise<Uint8Array | null> {
		let address = pictureAddress(raw);
		for (let redirects = 0; address !== null; redirects++) {
			const response = await ask(address, clock);
			if (response?.status === 200) return shrink(await readCapped(response, MAX_BYTES));
			// Unread, the body would hold its connection open.
			await response?.body?.cancel();
			const location = response?.headers.get('location');
			if (!response || !location || !REDIRECTS.includes(response.status)) return null;
			if (redirects === MAX_REDIRECTS) return null;
			address = pictureAddress(new URL(location, address).href);
		}
		return null;
	}

	return async (addresses) => {
		const clock = signal();
		const timedOut = new Promise<null>((done) =>
			clock.addEventListener('abort', () => done(null), { once: true })
		);
		async function firstPicture(): Promise<Uint8Array | null> {
			for (const raw of addresses.slice(0, MAX_ADDRESSES)) {
				const picture = await load(raw, clock).catch(() => null);
				if (picture !== null) return picture;
			}
			return null;
		}
		return Promise.race([timedOut, firstPicture()]);
	};
}

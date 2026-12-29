import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test';
import dns from 'node:dns/promises';
import { createPictureFetcher } from './picture';

const camera = await Bun.file(
	new URL('../../media/fixtures/camera.jpg', import.meta.url).pathname
).bytes();
const enlarged = (width: number, height: number) =>
	new Bun.Image(camera).resize(width, height, { fit: 'fill' }).png().bytes();
const smallPng = await enlarged(4, 2);

const PUBLIC = '93.184.216.34';
const SHOP = 'https://shop.example/a/uno.jpg?size=l';

/** A PNG chunk with its length and checksum. */
function chunk(type: string, data: Uint8Array): Uint8Array {
	const bytes = Buffer.alloc(12 + data.length);
	bytes.writeUInt32BE(data.length, 0);
	bytes.write(type, 4, 'latin1');
	bytes.set(data, 8);
	bytes.writeUInt32BE(Bun.hash.crc32(bytes.subarray(4, 8 + data.length)), 8 + data.length);
	return bytes;
}

/** The small PNG with a header that declares another size. */
function declaring(width: number, height: number): Uint8Array {
	const header = Buffer.from(smallPng.slice(16, 29));
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	return Buffer.concat([smallPng.slice(0, 8), chunk('IHDR', header), smallPng.slice(33)]);
}

/** The small PNG announced as the first of two frames. */
function animatedPng(): Uint8Array {
	const frames = Buffer.alloc(8);
	frames.writeUInt32BE(2, 0);
	const frame = Buffer.alloc(26);
	frame.writeUInt32BE(4, 4);
	frame.writeUInt32BE(2, 8);
	return Buffer.concat([
		smallPng.slice(0, 33),
		chunk('acTL', frames),
		chunk('fcTL', frame),
		smallPng.slice(33)
	]);
}

const picture = (bytes: Uint8Array = camera) => new Response(new Uint8Array(bytes));
const redirect = (location: string, status = 302) =>
	new Response(null, { status, headers: { location } });

/** A fetcher on planted answers, with what it resolved and asked for. */
function setUp({
	answer = () => picture(),
	hosts = {},
	resolve = (host) => Promise.resolve(hosts[host] ?? [PUBLIC])
}: {
	answer?: (call: number, url: string) => Response | Promise<Response>;
	hosts?: Record<string, string[]>;
	resolve?: (host: string) => Promise<string[]>;
} = {}) {
	const clock = new AbortController();
	const resolved: string[] = [];
	const calls: Array<{ url: string; init: BunFetchRequestInit }> = [];
	const load = createPictureFetcher({
		version: '1.2.3',
		fetch: (async (input: string, init: BunFetchRequestInit) => {
			calls.push({ url: input, init });
			return answer(calls.length, input);
		}) as typeof globalThis.fetch,
		resolve: (host) => {
			resolved.push(host);
			return resolve(host);
		},
		signal: () => clock.signal
	});
	return { load, clock, resolved, calls, urls: () => calls.map((call) => call.url) };
}

async function sizeOf(bytes: Uint8Array | null) {
	if (bytes === null) throw new Error('no picture');
	return new Bun.Image(bytes).metadata();
}

/** Lets everything already settled run on, so a call made too late would show. */
const drained = () => new Promise<void>((done) => setImmediate(done));

afterEach(() => mock.restore());

describe('the picture', () => {
	it('is a JPEG without the EXIF of its source', async () => {
		expect(Buffer.from(camera).includes('Exif')).toBe(true);
		const out = await setUp().load([SHOP]);
		expect(await sizeOf(out)).toEqual({ width: 8, height: 8, format: 'jpeg' });
		expect([...out!.slice(0, 2)]).toEqual([0xff, 0xd8]);
		expect(Buffer.from(out!).includes('Exif')).toBe(false);
	});

	it.each([
		[640, 400, 320, 200],
		[400, 640, 200, 320],
		[320, 320, 320, 320],
		[4, 2, 4, 2]
	])('of %i x %i comes out at %i x %i', async (width, height, outWidth, outHeight) => {
		const source = await enlarged(width, height);
		const out = await setUp({ answer: () => picture(source) }).load([SHOP]);
		expect(await sizeOf(out)).toEqual({ width: outWidth, height: outHeight, format: 'jpeg' });
	});

	it('is still when the source is an animated PNG', async () => {
		const out = await setUp({ answer: () => picture(animatedPng()) }).load([SHOP]);
		expect(await sizeOf(out)).toEqual({ width: 4, height: 2, format: 'jpeg' });
		expect(Buffer.from(out!).includes('acTL')).toBe(false);
	});

	it('may come from a WebP, and is packed at quality 80', async () => {
		const webp = await new Bun.Image(smallPng).webp().bytes();
		const jpeg = spyOn(Bun.Image.prototype, 'jpeg');
		const out = await setUp({ answer: () => picture(webp) }).load([SHOP]);
		expect(await sizeOf(out)).toEqual({ width: 4, height: 2, format: 'jpeg' });
		expect(jpeg.mock.calls).toEqual([[{ quality: 80 }]]);
	});

	it('may weigh 2 MB, and not one byte more', async () => {
		const padded = (size: number) => Buffer.concat([camera, Buffer.alloc(size - camera.length)]);
		const full = setUp({ answer: () => picture(padded(2_097_152)) });
		expect((await sizeOf(await full.load([SHOP]))).width).toBe(8);
		const over = setUp({ answer: () => picture(padded(2_097_153)) });
		expect(await over.load([SHOP])).toBeNull();
	});

	it.each([
		[3001, 3000],
		[20_000, 20_000]
	])('is refused at %i x %i pixels, though 3000 x 3000 pass', async (width, height) => {
		const full = await enlarged(3000, 3000);
		const out = await setUp({ answer: () => picture(full) }).load([SHOP]);
		expect((await sizeOf(out)).width).toBe(320);
		const shrink = spyOn(Bun.Image.prototype, 'bytes');
		const { load } = setUp({ answer: () => picture(declaring(width, height)) });
		expect(await load([SHOP])).toBeNull();
		await expect(shrink.mock.results[0]?.value).rejects.toMatchObject({
			code: 'ERR_IMAGE_TOO_MANY_PIXELS'
		});
	});

	it('may weigh 100 KB once small, and not one byte more', async () => {
		// Even pure noise stays below at this size, so the encoder's answer is planted.
		const encode = spyOn(Bun.Image.prototype, 'bytes');
		encode.mockResolvedValue(new Uint8Array(100_000));
		expect(await setUp().load([SHOP])).toHaveLength(100_000);
		encode.mockResolvedValue(new Uint8Array(100_001));
		expect(await setUp().load([SHOP])).toBeNull();
		expect(encode).toHaveBeenCalledTimes(2);
	});

	it.each([
		['a page that calls itself a JPEG', Buffer.from('<!doctype html><p>Sign in</p>')],
		['a GIF', Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64')],
		['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
		['a JPEG cut off after its first bytes', Buffer.from(camera.slice(0, 40))],
		['an empty body', Buffer.alloc(0)]
	])('is refused for %s', async (_, body) => {
		const { load, calls } = setUp({
			answer: () => new Response(body, { headers: { 'content-type': 'image/jpeg' } })
		});
		expect(await load([SHOP])).toBeNull();
		expect(calls).toHaveLength(1);
	});
});

describe('the request', () => {
	it('goes to the checked address under the name of the host, with three headers', async () => {
		const { load, calls, resolved } = setUp({ hosts: { 'shop.example': [PUBLIC, '1.1.1.1'] } });
		expect(await load([`${SHOP}#top`, 'https://other.example/2.jpg'])).not.toBeNull();
		expect(resolved).toEqual(['shop.example']);
		expect(calls).toHaveLength(1);
		const { url, init } = calls[0]!;
		expect(url).toBe(`https://${PUBLIC}/a/uno.jpg?size=l`);
		expect(init.headers).toEqual({
			host: 'shop.example',
			'user-agent': 'Stella/1.2.3',
			accept: 'image/*'
		});
		expect(init.tls).toEqual({ serverName: 'shop.example' });
		expect(init.redirect).toBe('manual');
	});

	it.each([
		['one private address among public ones', [PUBLIC, '10.0.0.5']],
		['only a private address', ['192.168.1.4']],
		['an IPv6 address', ['2606:2800:220:1::1']],
		['no address', []]
	])('is not sent to a host with %s', async (_, addresses) => {
		const { load, calls, resolved } = setUp({ hosts: { 'shop.example': addresses } });
		expect(await load([SHOP])).toBeNull();
		expect(resolved).toEqual(['shop.example']);
		expect(calls).toEqual([]);
	});

	it('is not sent, nor the host looked up, without https', async () => {
		const { load, calls, resolved } = setUp();
		expect(await load(['http://shop.example/uno.jpg'])).toBeNull();
		expect(resolved).toEqual([]);
		expect(calls).toEqual([]);
	});
});

describe('a redirect', () => {
	it.each([301, 302, 303, 307, 308])('with %i is followed on the named host', async (status) => {
		const { load, calls, resolved, urls } = setUp({
			answer: (call) => (call === 1 ? redirect('../b/2.jpg', status) : picture())
		});
		expect(await load([SHOP])).not.toBeNull();
		expect(resolved).toEqual(['shop.example', 'shop.example']);
		expect(urls()).toEqual([`https://${PUBLIC}/a/uno.jpg?size=l`, `https://${PUBLIC}/b/2.jpg`]);
		expect(calls[1]!.init.headers).toMatchObject({ host: 'shop.example' });
	});

	it('to another host goes to that host, checked anew', async () => {
		const { load, calls, urls } = setUp({
			answer: (call) => (call === 1 ? redirect('https://cdn.example/1.jpg') : picture()),
			hosts: { 'cdn.example': ['1.1.1.1'] }
		});
		expect(await load([SHOP])).not.toBeNull();
		expect(urls()[1]).toBe('https://1.1.1.1/1.jpg');
		expect(calls[1]!.init.headers).toMatchObject({ host: 'cdn.example' });
		expect(calls[1]!.init.tls).toEqual({ serverName: 'cdn.example' });
	});

	it.each([
		['a host at home', 'https://nas.example/1.jpg', ['shop.example', 'nas.example']],
		['http', 'http://shop.example/1.jpg', ['shop.example']],
		['an IP address', 'https://127.0.0.1/1.jpg', ['shop.example']],
		['no address at all', 'https://', ['shop.example']]
	])('to %s is not followed', async (_, location, looked) => {
		const { load, calls, resolved } = setUp({
			answer: (call) => (call === 1 ? redirect(location) : picture()),
			hosts: { 'nas.example': ['127.0.0.1'] }
		});
		expect(await load([SHOP])).toBeNull();
		expect(resolved).toEqual(looked);
		expect(calls).toHaveLength(1);
	});

	it('is followed twice, not three times', async () => {
		const chain = (redirects: number) =>
			setUp({ answer: (call) => (call <= redirects ? redirect(`/${call}.jpg`) : picture()) });
		const two = chain(2);
		expect(await two.load([SHOP])).not.toBeNull();
		expect(two.calls).toHaveLength(3);
		const three = chain(3);
		expect(await three.load([SHOP])).toBeNull();
		expect(three.calls).toHaveLength(3);
	});
});

describe('the addresses', () => {
	const five = [1, 2, 3, 4, 5].map((n) => `https://shop.example/${n}.jpg`);

	it.each([
		['answers 403', () => new Response(null, { status: 403 })],
		['answers 206 with a picture', () => new Response(new Uint8Array(camera), { status: 206 })],
		['redirects without a location', () => new Response(null, { status: 302 })],
		['answers 300 with a location', () => redirect('/2.jpg', 300)],
		['cannot be reached', () => Promise.reject(new Error('refused'))]
	])('pass on to the second when the first %s', async (_, first) => {
		const { load, urls } = setUp({ answer: (call) => (call === 1 ? first() : picture()) });
		expect(await load(five)).not.toBeNull();
		expect(urls()).toEqual([`https://${PUBLIC}/1.jpg`, `https://${PUBLIC}/2.jpg`]);
	});

	it('pass on to the second when the first host cannot be looked up', async () => {
		const { load, urls } = setUp({
			resolve: (host) =>
				host === 'gone.example' ? Promise.reject(new Error('ENOTFOUND')) : Promise.resolve([PUBLIC])
		});
		expect(await load(['https://gone.example/1.jpg', SHOP])).not.toBeNull();
		expect(urls()).toEqual([`https://${PUBLIC}/a/uno.jpg?size=l`]);
	});

	it('are tried three at most, a refused one counted', async () => {
		const { load, calls, urls } = setUp({ answer: () => Promise.reject(new Error('refused')) });
		expect(await load(five)).toBeNull();
		expect(urls()).toEqual([1, 2, 3].map((n) => `https://${PUBLIC}/${n}.jpg`));
		calls.length = 0;
		expect(await load(['not an address', ...five])).toBeNull();
		expect(urls()).toEqual([`https://${PUBLIC}/1.jpg`, `https://${PUBLIC}/2.jpg`]);
	});

	it('that answer no picture have their body let go', async () => {
		const cancelled: number[] = [];
		const { load } = setUp({
			answer: (call) =>
				new Response(new ReadableStream({ cancel: () => void cancelled.push(call) }), {
					status: call === 1 ? 302 : 403,
					headers: { location: '/2.jpg' }
				})
		});
		expect(await load([SHOP])).toBeNull();
		expect(cancelled).toEqual([1, 2]);
	});

	it('may be none', async () => {
		const { load, calls } = setUp();
		expect(await load([])).toBeNull();
		expect(calls).toEqual([]);
	});
});

describe('the clock', () => {
	it.each([
		['lookup', 0],
		['request', 1]
	])('ends a %s that never answers', async (step, asked) => {
		const hang = () => {
			queueMicrotask(() => clock.abort());
			return new Promise<never>(() => {});
		};
		const { load, clock, calls } = setUp(step === 'lookup' ? { resolve: hang } : { answer: hang });
		expect(await load([SHOP, SHOP])).toBeNull();
		expect(calls).toHaveLength(asked);
	});

	it('ends a body that never ends', async () => {
		const { load, clock } = setUp({
			answer: () =>
				new Response(
					new ReadableStream({
						pull: () => {
							clock.abort();
							return new Promise(() => {});
						}
					})
				)
		});
		expect(await load([SHOP])).toBeNull();
	});

	it('lets no hop and no further address follow', async () => {
		const { load, clock, calls, resolved } = setUp({
			answer: (call) => {
				if (call === 2) clock.abort();
				return redirect(`/${call}.jpg`);
			}
		});
		expect(await load([SHOP, 'https://other.example/1.jpg'])).toBeNull();
		await drained();
		expect(calls).toHaveLength(2);
		expect(resolved).toEqual(['shop.example', 'shop.example']);
	});

	it('lets no request follow a lookup that answers too late', async () => {
		const { load, clock, calls, resolved } = setUp({
			resolve: () => {
				clock.abort();
				return Promise.resolve([PUBLIC]);
			}
		});
		expect(await load([SHOP, SHOP])).toBeNull();
		await drained();
		expect(resolved).toHaveLength(1);
		expect(calls).toEqual([]);
	});

	it("stops a request itself, as does the request's own 2.5 s", async () => {
		const own = new AbortController();
		const timeout = spyOn(AbortSignal, 'timeout').mockReturnValue(own.signal);
		const byClock = setUp();
		await byClock.load([SHOP]);
		expect(timeout.mock.calls).toEqual([[2500]]);
		expect(byClock.calls[0]!.init.signal!.aborted).toBe(false);
		byClock.clock.abort();
		expect(byClock.calls[0]!.init.signal!.aborted).toBe(true);

		const byOwn = setUp();
		await byOwn.load([SHOP]);
		expect(byOwn.calls[0]!.init.signal!.aborted).toBe(false);
		own.abort();
		expect(byOwn.calls[0]!.init.signal!.aborted).toBe(true);
	});

	it('is 4 s for the whole call, and hosts are looked up for IPv4 only, by default', async () => {
		const never = new AbortController().signal;
		const timeout = spyOn(AbortSignal, 'timeout').mockReturnValue(never);
		const lookup = spyOn(dns, 'lookup').mockResolvedValue([
			{ address: PUBLIC, family: 4 }
		] as never);
		const asked: string[] = [];
		const answer = (input: string | URL | Request) => {
			asked.push(String(input));
			return Promise.resolve(picture());
		};
		const load = createPictureFetcher({
			version: '1.2.3',
			fetch: Object.assign(answer, { preconnect: () => {} })
		});
		expect((await sizeOf(await load([SHOP]))).format).toBe('jpeg');
		expect(asked).toEqual([`https://${PUBLIC}/a/uno.jpg?size=l`]);
		expect(timeout.mock.calls).toEqual([[4000], [2500]]);
		expect(lookup.mock.calls as unknown[]).toEqual([['shop.example', { family: 4, all: true }]]);
	});
});

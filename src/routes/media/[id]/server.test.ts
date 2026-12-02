import { describe, expect, it } from 'bun:test';
import type { RequestEvent } from '@sveltejs/kit';
import { GET } from './+server';

function eventFor(mime: string) {
	return {
		locals: {
			user: { id: 'u-1', householdId: 'h-1' },
			locale: 'en',
			services: {
				media: {
					photoFiles: { getVisiblePhotoFile: async () => ({ path: 'p.bin', mime }) },
					streams: { open: async () => ({ body: new Blob(['x']).stream(), size: 1 }) }
				}
			}
		},
		params: { id: 'p-1' },
		url: new URL('http://x/media/p-1')
	} as unknown as RequestEvent;
}

const statusOf = async (mime: string) => {
	try {
		const res = await GET(eventFor(mime) as never);
		return { status: res.status, type: res.headers.get('Content-Type') };
	} catch (e) {
		return { status: (e as { status: number }).status, type: null };
	}
};

describe('GET /media/[id]', () => {
	it('serves an allowlisted image type', async () => {
		expect(await statusOf('image/png')).toEqual({ status: 200, type: 'image/png' });
	});

	it('does not serve a stored row with a non-allowlisted type as that type', async () => {
		expect(await statusOf('text/html')).toEqual({ status: 404, type: null });
	});
});

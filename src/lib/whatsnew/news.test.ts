import { describe, expect, it } from 'bun:test';
import { allNews, newsFor, newsIn } from './news';
import type { Point, Release } from './parse';

const point = (title: string): Point => ({ title, sentence: 's.', place: 'everywhere' });
const release = (version: string, count = 1): Release => ({
	version,
	points:
		count === 0
			? {}
			: {
					en: Array.from({ length: count }, (_, i) => point(`en${i}`)),
					de: Array.from({ length: count }, (_, i) => point(`de${i}`))
				}
});
const versions = (news: ReturnType<typeof newsFor>) => news.show.map((r) => r.version);

describe('newsFor', () => {
	const all = [
		release('0.1.12'),
		release('0.1.11', 0),
		release('0.1.10'),
		release('0.1.9'),
		release('0.1.8'),
		release('0.1.2')
	];

	it('shows nothing on first use and remembers the running version', () => {
		expect(newsFor(all, '0.1.10', null)).toEqual({ show: [], seen: '0.1.10' });
	});

	it('shows the skipped versions newest first, without those that have no points', () => {
		const news = newsFor(all, '0.1.11', '0.1.8');
		expect(versions(news)).toEqual(['0.1.10', '0.1.9']);
		expect(news.seen).toBe('0.1.11');
	});

	it('shows at most three versions', () => {
		expect(versions(newsFor(all, '0.1.12', '0.1.2'))).toEqual(['0.1.12', '0.1.10', '0.1.9']);
	});

	it('shows at most three points per version and language', () => {
		const [news] = newsFor([release('0.1.9', 5)], '0.1.9', '0.1.8').show;
		expect(news?.points.en?.map((p) => p.title)).toEqual(['en0', 'en1', 'en2']);
		expect(news?.points.de?.map((p) => p.title)).toEqual(['de0', 'de1', 'de2']);
	});

	it.each(['0.1.9', '0.1.8'])(
		'shows nothing and keeps the seen version when %s runs after 0.1.9',
		(running) => {
			expect(newsFor(all, running, '0.1.9')).toEqual({ show: [], seen: '0.1.9' });
		}
	);

	it('shows nothing twice after a rollback and the update again', () => {
		const rolledBack = newsFor(all, '0.1.8', '0.1.10');
		expect(newsFor(all, '0.1.10', rolledBack.seen).show).toEqual([]);
	});

	it.each([
		['has no section', '0.1.13'],
		['has nothing visible', '0.1.11']
	])('shows nothing but moves on when the only new version %s', (_, running) => {
		const seen = running === '0.1.13' ? '0.1.12' : '0.1.10';
		expect(newsFor(all, running, seen)).toEqual({ show: [], seen: running });
	});

	it('ignores sections above the running version', () => {
		expect(versions(newsFor(all, '0.1.9', '0.1.8'))).toEqual(['0.1.9']);
	});
});

describe('allNews', () => {
	it('lists every release with points up to the running one, newest first and uncut', () => {
		const all = [
			release('0.1.2'),
			release('0.1.10', 5),
			release('0.1.9', 0),
			release('0.1.11'),
			release('0.1.8'),
			release('0.1.7')
		];
		const list = allNews(all, '0.1.10');
		expect(list.map((r) => r.version)).toEqual(['0.1.10', '0.1.8', '0.1.7', '0.1.2']);
		expect(list[0]?.points.en).toHaveLength(5);
	});

	it('is empty when only a pending release has points', () => {
		expect(allNews([release('0.1.36')], '0.1.35')).toEqual([]);
	});
});

describe('newsIn', () => {
	it('reads the points in the language asked for, and drops a release without them', () => {
		expect(newsIn([release('0.1.2'), release('0.1.1', 0)], 'de')).toEqual([
			{ version: '0.1.2', points: [point('de0')] }
		]);
	});
});

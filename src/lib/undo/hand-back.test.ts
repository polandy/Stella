import { describe, expect, it } from 'bun:test';
import { HandBack } from './hand-back';

const neverOpens = () => Promise.reject(new Error('opened'));

describe('HandBack', () => {
	it('gives it to the place on screen without opening a page', async () => {
		const back = new HandBack<string>();
		const got: string[] = [];
		back.place('c1', (value) => got.push(value) > 0);
		expect(await back.give('c1', 'text', neverOpens)).toBe(true);
		expect(got).toEqual(['text']);
	});

	it('opens the page first when its place is not on screen', async () => {
		const back = new HandBack<string>();
		const got: string[] = [];
		const open = async () => void back.place('c1', (value) => got.push(value) > 0);
		expect(await back.give('c1', 'text', open)).toBe(true);
		expect(got).toEqual(['text']);
	});

	it('opens the page when the place on screen cannot show it, and asks again', async () => {
		const back = new HandBack<string>();
		let filtered = true;
		back.place('c1', () => !filtered);
		const open = async () => void (filtered = false);
		expect(await back.give('c1', 'text', open)).toBe(true);
	});

	it('says so when nobody took it, also with another place on screen', async () => {
		const back = new HandBack<string>();
		const got: string[] = [];
		back.place('c2', (value) => got.push(value) > 0);
		expect(await back.give('c1', 'text', async () => {})).toBe(false);
		expect(got).toEqual([]);
	});

	it('gives nothing to a place that went, and keeps the one that came after it', async () => {
		const back = new HandBack<string>();
		const got: string[] = [];
		const leave = back.place('c1', () => got.push('old') > 0);
		back.place('c1', () => got.push('new') > 0);
		leave();
		expect(await back.give('c1', 'text', neverOpens)).toBe(true);
		expect(got).toEqual(['new']);
	});
});

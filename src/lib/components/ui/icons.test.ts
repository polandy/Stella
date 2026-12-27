import { describe, expect, it } from 'bun:test';
import { AtSign, Hash } from '@lucide/svelte';
import { ICONS } from './icons';

describe('ICONS', () => {
	it('shows the @ and # of a moment’s Focus as those signs', () => {
		expect(ICONS.mention).toBe(AtSign);
		expect(ICONS.hashtag).toBe(Hash);
	});
});

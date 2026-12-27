import { describe, expect, it } from 'bun:test';
import { createTranslator } from '../i18n/translate';
import { announceSessionEnded } from './session-ended';
import { noticeSignedOutSaves } from './session-ended-notice';

describe('noticeSignedOutSaves', () => {
	it('says nothing was saved and offers sign-in in a new tab, until taken off', () => {
		const shown: unknown[] = [];
		const stop = noticeSignedOutSaves(
			{ notifyWithLink: (...notice) => void shown.push(notice) },
			createTranslator('en')
		);
		announceSessionEnded();
		stop();
		announceSessionEnded();
		expect(shown).toEqual([
			[
				'Not saved: you are signed out. Sign in, then save again.',
				{ label: 'Sign in', href: '/login', newTab: true },
				30_000
			]
		]);
	});
});

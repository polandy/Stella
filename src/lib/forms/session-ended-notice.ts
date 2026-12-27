import type { Translate } from '../i18n/translate';
import type { NoticeLink } from '../undo/pending-removals';
import { SIGN_IN_PATH } from '../undo/submit-action';
import { onSessionEnded } from './session-ended';

/** Long enough to read and follow; another Save shows it again. */
const SIGN_IN_NOTICE_MS = 30_000;

interface Notifier {
	notifyWithLink(text: string, link: NoticeLink, windowMs?: number): void;
}

/** Tells the member a save was turned away; returns the unsubscribe. */
export function noticeSignedOutSaves(notifier: Notifier, t: Translate): () => void {
	return onSessionEnded(() =>
		notifier.notifyWithLink(
			t('auth.sessionEnded.notSaved'),
			{ label: t('auth.sessionEnded.signIn'), href: SIGN_IN_PATH, newTab: true },
			SIGN_IN_NOTICE_MS
		)
	);
}

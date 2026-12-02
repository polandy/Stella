import { describe, expect, it } from 'bun:test';
import { parseVersion } from './server/domain/release/version';
import { APP_VERSION } from './version';

describe('APP_VERSION', () => {
	it('is a release number the update check can read', () => {
		// A pre-release suffix would make the version unreadable and silently switch the release check off.
		expect(parseVersion(APP_VERSION)).not.toBeNull();
	});
});

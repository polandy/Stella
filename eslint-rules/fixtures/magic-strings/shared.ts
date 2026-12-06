// Fixture for magic-strings.test.ts: the other file of a repeated literal, and exempt uses that must not count.
import { t } from './i18n';

export const TAKEN = 'exported-literal';
const KINDS = ['const-literal'] as const;
type Kind = 'type-literal';
const keyed = { 'object-key': 1 };

export function label(kind: Kind): string {
	return keyed['object-key']
		? t('key-literal')
		: `${KINDS[0]}${kind}shared-literal`.concat('shared-literal');
}

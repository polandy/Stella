import { AVATAR_ACCENTS, type Accent } from '../design/tokens';

// Initials on a colour derived from the id, so a person keeps one accent everywhere (docs/dev/05 §5.10).

/** Up to two uppercase initials from a display name; '?' when there's nothing usable. */
export function initials(name: string): string {
	const words = name.trim().split(/\s+/).filter(Boolean);
	if (words.length === 0) return '?';
	if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
	return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

/** A stable accent for a contact id, drawn from the accents avatars may use. */
export function avatarAccent(id: string): Accent {
	let hash = 0;
	for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
	return AVATAR_ACCENTS[hash % AVATAR_ACCENTS.length];
}

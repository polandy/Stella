// The web app manifest (docs/dev/02 §2.18), built so its launcher-visible name and description come from the catalogue.

import { DEFAULT_APP_BACKGROUND } from '#lib/design/app-colors.js';
import type { Translate } from '#lib/i18n/translate.js';

/** How a launcher is allowed to treat an icon: crop it to its own shape, or leave it be. */
export type IconPurpose = 'any' | 'maskable';

/** One entry of the manifest's `icons` array. */
export interface ManifestIcon {
	src: string;
	sizes: string;
	type: string;
	purpose: IconPurpose;
}

/** The subset of the manifest spec Stella fills in. */
export interface WebAppManifest {
	name: string;
	short_name: string;
	description: string;
	id: string;
	start_url: string;
	scope: string;
	display: 'standalone';
	orientation: 'portrait-primary' | 'any';
	background_color: string;
	theme_color: string;
	icons: ManifestIcon[];
	share_target: ShareTarget;
}

/** The Web Share Target entry (docs/dev/02 §2.18.3); a POST so photos come along, taken by the service worker unless the app is not installed. */
export interface ShareTarget {
	action: string;
	method: 'POST';
	enctype: 'multipart/form-data';
	params: {
		title: string;
		text: string;
		url: string;
		files: { name: string; accept: string[] }[];
	};
}

/** Where a share lands, and the form fields its parts arrive in. */
const SHARE_TARGET: ShareTarget = {
	action: '/share',
	method: 'POST',
	enctype: 'multipart/form-data',
	params: {
		title: 'title',
		text: 'text',
		url: 'url',
		files: [{ name: 'files', accept: ['image/*'] }]
	}
};

/** Where the generated icons are served from, under `static/`. */
const ICON_PATH = '/icons';

/** 192 and 512 for Android, and a maskable 512 with padding for launchers that crop. */
export const APP_ICONS: readonly ManifestIcon[] = [
	{ src: `${ICON_PATH}/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
	{ src: `${ICON_PATH}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
	{
		src: `${ICON_PATH}/icon-maskable-512.png`,
		sizes: '512x512',
		type: 'image/png',
		purpose: 'maskable'
	}
];

/** iOS takes only a PNG `apple-touch-icon` and crops it itself, so this one is full-bleed. */
export const APPLE_TOUCH_ICON: ManifestIcon = {
	src: `${ICON_PATH}/apple-touch-icon-180.png`,
	sizes: '180x180',
	type: 'image/png',
	purpose: 'any'
};

/** The manifest as the reader's browser should receive it. */
export function buildManifest(t: Translate): WebAppManifest {
	return {
		name: t('pwa.name'),
		short_name: t('pwa.shortName'),
		description: t('pwa.description'),
		// Pinned: without an id the browser derives one from start_url and would see a new app after a change.
		id: '/',
		start_url: '/',
		// The whole origin, or following a link to a person would leave the installed window.
		scope: '/',
		display: 'standalone',
		orientation: 'any',
		background_color: DEFAULT_APP_BACKGROUND,
		theme_color: DEFAULT_APP_BACKGROUND,
		icons: [...APP_ICONS],
		share_target: SHARE_TARGET
	};
}

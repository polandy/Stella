// iOS Safari reads a downward pan on a Fullscreen-API element as swipe-to-dismiss, undetectable, so this is the one user-agent sniff, by device as all iOS browsers are WebKit.

/** As much of `navigator` as the decision reads. */
export interface DeviceHints {
	userAgent: string;
	platform: string;
	maxTouchPoints: number;
}

/** Whether a drag would dismiss native full screen here — true only on an iPhone or iPad. */
export const dismissesFullscreenOnDrag = ({
	userAgent,
	platform,
	maxTouchPoints
}: DeviceHints): boolean =>
	/iPad|iPhone|iPod/.test(userAgent) ||
	// iPadOS reports itself as a Mac; a Mac never has touch points, so this only matches an iPad.
	(platform === 'MacIntel' && maxTouchPoints > 1);

/** Escape leaves the app-level full screen, unless something inside took it first. */
export const leavesOverlayOn = ({
	key,
	defaultPrevented
}: Pick<KeyboardEvent, 'key' | 'defaultPrevented'>): boolean =>
	key === 'Escape' && !defaultPrevented;

// The page backgrounds as hex where a CSS variable cannot reach: the `theme-color` meta and the manifest (docs/dev/05 §5.2.1).

/** A theme the interface ships, as the shell chooses between them. */
export type AppTheme = 'light' | 'dark';

/** `--bg` (Catppuccin `mantle`) in each theme — what a page is painted on. */
export const APP_BACKGROUND: Record<AppTheme, string> = {
	light: '#e6e9ef',
	dark: '#181825'
};

/** Light when the theme is unknown (the manifest is read at install): light chrome around a dark page reads as a border, the reverse as a bug. */
export const DEFAULT_APP_BACKGROUND = APP_BACKGROUND.light;

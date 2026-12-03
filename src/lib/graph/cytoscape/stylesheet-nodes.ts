import { mixHex } from '../../design/color';
import { FRAME } from '../layout/group-blocks';
import {
	LABEL_MIN_ZOOMED_FONT_SIZE,
	CIRCLE_LABEL_WIDTH,
	NAME_FONT_SIZE,
	NODE_LABEL_WIDTH
} from '../layout/legibility';
import { nameInTwoLines } from '../name-lines';
import { expandBadge } from './badge';
import { initialsImage } from './node-initials';
import { HAS_MORE_CLASS, LIT_CLASS } from './canvas-classes';
import type { CyStyle, StyleContext, StyledElement } from './stylesheet';

/** How far a person's name sits below their disc, in model units. */
const NAME_MARGIN = 6;
/** A circle's pill height off the family tree, in model units. */
const CIRCLE_HEIGHT = 28;

export function nodeStyles({ p, tree, transition }: StyleContext): CyStyle[] {
	// One badge image per count, built once per palette: every node with "+3" shares it.
	const badges = new Map<number, string>();
	const badgeOf = (ele: StyledElement): string => {
		const count = Number(ele.data('more'));
		let uri = badges.get(count);
		if (uri === undefined) {
			uri = expandBadge(count, { fill: p.card, text: p.fg, ring: p.fgSubtle }).uri;
			badges.set(count, uri);
		}
		return uri;
	};
	// One initials image per text, built once per palette like the badges.
	const initialImages = new Map<string, string>();
	const initialsOf = (ele: StyledElement): string => {
		const text = String(ele.data('initials') ?? '');
		let uri = initialImages.get(text);
		if (uri === undefined) {
			uri = initialsImage(text, p.fg);
			initialImages.set(text, uri);
		}
		return uri;
	};
	// In the tree a person's role goes on a second line under the name ("Father").
	const nameAndRole = (ele: StyledElement): string => {
		const name = String(ele.data('label') ?? '');
		const role = String(ele.data('role') ?? '');
		return role ? `${name}\n${role}` : name;
	};

	return [
		{
			selector: 'node.person',
			style: {
				'background-color': p.card,
				// The diameter the elements carry: a square-root scale of the lines on the map.
				width: 'data(size)',
				height: 'data(size)',
				label: tree
					? nameAndRole
					: (ele: StyledElement) => nameInTwoLines(String(ele.data('label') ?? '')),
				color: p.fg,
				'font-size': NAME_FONT_SIZE,
				'font-family': p.fontSans,
				'text-valign': 'bottom',
				'text-margin-y': NAME_MARGIN,
				'text-max-width': `${NODE_LABEL_WIDTH}px`,
				// A name is broken onto two lines (`nameInTwoLines`); in the tree its role takes the second.
				'text-wrap': 'wrap',
				'min-zoomed-font-size': LABEL_MIN_ZOOMED_FONT_SIZE,
				'border-width': 3,
				'text-background-color': p.bg,
				'text-background-opacity': 0.65,
				'text-background-shape': 'roundrectangle',
				'text-background-padding': '2px',
				'transition-property': 'opacity, border-width, border-color',
				'transition-duration': transition
			}
		},
		// The avatar's disc (docs/dev/05 §5.10), so a face keeps its colour between the list and the map.
		...Object.entries(p.accents).map(([name, hex]) => ({
			selector: `node.person[accent = "${name}"]`,
			style: { 'background-color': mixHex(hex, p.avatarTint, p.card), 'border-color': hex }
		})),
		// A person with a photo wears it, clipped to the disc; the accent stays as the border.
		{
			selector: 'node.person.has-photo',
			style: {
				'background-image': 'data(photo)',
				'background-fit': 'cover',
				'background-clip': 'node',
				'background-image-crossorigin': 'use-credentials'
			}
		},
		// Nobody is a blank disc: without a photo the initials sit in it, the centre's included.
		{
			selector: 'node.person:not(.has-photo)',
			style: {
				'background-image': initialsOf,
				'background-fit': 'contain',
				'background-clip': 'node',
				'background-width': '70%',
				'background-height': '70%'
			}
		},
		{
			selector: 'node.center',
			style: { 'border-color': p.primary, 'border-width': 4, 'font-weight': 600, 'z-index': 10 }
		},
		// A soft glow finds the tree's centre, fainter than a selection's halo.
		...(tree
			? [
					{
						selector: 'node.center',
						style: {
							'underlay-color': p.primary,
							'underlay-opacity': 0.15,
							'underlay-padding': 10,
							'underlay-shape': 'ellipse'
						}
					}
				]
			: []),
		// The dead keep full weight, drained to grey with a double ring, so the mark holds without colour.
		{
			selector: 'node.deceased',
			style: {
				'background-color': mixHex(p.fgSubtle, p.avatarTint, p.card),
				'border-color': p.fgSubtle,
				'border-style': 'double',
				'border-width': 5
			}
		},
		// Circle names use the text colour: lavender on its own tint fell under AA in Latte.
		{
			selector: 'node.circle',
			style: {
				shape: 'round-rectangle',
				'background-color': mixHex(p.membership, 20, p.card),
				'border-color': p.membership,
				'border-width': 2,
				width: 'label',
				// On the shelf a circle's pill grows to its two-line caption (`shelf-captions.ts`).
				height: tree ? 'label' : CIRCLE_HEIGHT,
				padding: '8px',
				label: tree ? nameAndRole : 'data(label)',
				...(tree ? { 'text-wrap': 'wrap', 'text-max-width': `${CIRCLE_LABEL_WIDTH}px` } : {}),
				color: p.fg,
				'font-size': NAME_FONT_SIZE,
				'font-weight': 600,
				'text-valign': 'center',
				'text-halign': 'center',
				'min-zoomed-font-size': LABEL_MIN_ZOOMED_FONT_SIZE
			}
		},
		// Cytoscape sizes a compound node around its members; role and count sit on top.
		{
			selector: 'node.role-group',
			style: {
				shape: 'round-rectangle',
				'background-color': mixHex(p.membership, 8, p.card),
				'background-opacity': 0.7,
				'border-color': p.membership,
				'border-width': 1.5,
				padding: `${FRAME.padding}px`,
				label: 'data(label)',
				color: p.fg,
				'font-size': 11,
				'font-weight': 600,
				'font-family': p.fontSans,
				'text-valign': 'top',
				'text-halign': 'center',
				'text-margin-y': -4,
				'text-background-color': p.bg,
				'text-background-opacity': 0.85,
				'text-background-shape': 'roundrectangle',
				'text-background-padding': '3px',
				'min-zoomed-font-size': LABEL_MIN_ZOOMED_FONT_SIZE,
				'compound-sizing-wrt-labels': 'include',
				'transition-property': 'opacity, border-width, border-color',
				'transition-duration': transition
			}
		},
		// "+N" is an image (the canvas has no DOM), drawn outside the disc so a photo stays whole.
		{
			selector: `node.${HAS_MORE_CLASS}`,
			style: {
				'background-image': (ele: StyledElement) => [badgeOf(ele)],
				'background-fit': 'none',
				'background-clip': 'none',
				'background-image-containment': 'over',
				'background-width': 'auto',
				'background-height': 'auto',
				'background-position-x': '100%',
				'background-position-y': '0%',
				'background-offset-x': 10,
				'background-offset-y': -6,
				'bounds-expansion': 16
			}
		},
		{
			selector: `node.person.${HAS_MORE_CLASS}:not(.has-photo)`,
			style: {
				'background-image': (ele: StyledElement) => [initialsOf(ele), badgeOf(ele)],
				'background-fit': ['contain', 'none'],
				'background-clip': ['node', 'none'],
				'background-image-containment': ['inside', 'over'],
				'background-width': ['70%', 'auto'],
				'background-height': ['70%', 'auto'],
				'background-position-x': ['50%', '100%'],
				'background-position-y': ['50%', '0%'],
				'background-offset-x': [0, 10],
				'background-offset-y': [0, -6]
			}
		},
		{
			selector: `node.has-photo.${HAS_MORE_CLASS}`,
			style: {
				'background-image': (ele: StyledElement) => [String(ele.data('photo')), badgeOf(ele)],
				'background-fit': ['cover', 'none'],
				'background-clip': ['node', 'none'],
				'background-image-containment': ['inside', 'over'],
				'background-width': ['auto', 'auto'],
				'background-height': ['auto', 'auto'],
				'background-position-x': ['50%', '100%'],
				'background-position-y': ['50%', '0%'],
				'background-offset-x': [0, 10],
				'background-offset-y': [0, -6]
			}
		}
	];
}

/** Lit names grown by `growth` while zoomed out; never in the family tree, whose names wrap over roles. */
export function grownNames(growth: number): CyStyle[] {
	if (growth === 1) return [];
	return [
		{
			selector: `node.person.${LIT_CLASS}`,
			style: {
				'font-size': NAME_FONT_SIZE * growth,
				'text-max-width': `${NODE_LABEL_WIDTH * growth}px`,
				'text-margin-y': NAME_MARGIN * growth
			}
		},
		{
			selector: `node.circle.${LIT_CLASS}`,
			style: { 'font-size': NAME_FONT_SIZE * growth, height: CIRCLE_HEIGHT * growth }
		}
	];
}

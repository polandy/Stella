import { CURSOR_CLASS, DRAGGED_LINE_CLASS, HOVERED_CLASS, TUCKED_CLASS } from './canvas-classes';
import { edgeStyles, lineColour } from './stylesheet-edges';
import { markStyles } from './stylesheet-marks';
import { nodeStyles } from './stylesheet-nodes';
import { parentKindStates } from './stylesheet-parent-kinds';
import type { Palette } from './theme';

// Palette in, Cytoscape style array out; every colour comes from the semantic tokens.

/** Loosely-typed Cytoscape style entry (keeps the library out of pure code). */
export interface CyStyle {
	selector: string;
	style: Record<string, unknown>;
}

/** How the caller wants the canvas drawn, beyond the colours. */
export interface StylesheetOptions {
	/** Name every line at once; the caller turns it off once names no longer fit (`edgeLabelsFit`). */
	edgeLabels?: boolean;
	/** The reader asked for less motion: a state change (selection, fading) is then instant. */
	reducedMotion?: boolean;
	/** Draw the family tree: roles under names, the centre softly lit, lines unnamed unless `edgeLabels`. */
	familyTree?: boolean;
}

/** The element accessor a function-valued style reads; Cytoscape hands it the element. */
export interface StyledElement {
	data(key: string): unknown;
}

/** What every part of the stylesheet is drawn from. */
export interface StyleContext {
	p: Palette;
	options: StylesheetOptions;
	/** Drawn as the family tree (`StylesheetOptions.familyTree`). */
	tree: boolean;
	/** How long a state change takes: none when the reader asked for less motion. */
	transition: string;
}

export function buildStylesheet(p: Palette, options: StylesheetOptions = {}): CyStyle[] {
	const context: StyleContext = {
		p,
		options,
		tree: options.familyTree === true,
		transition: options.reducedMotion ? '0ms' : '150ms'
	};
	const { tree } = context;

	return [
		...nodeStyles(context),
		...edgeStyles(context),
		...markStyles(context),
		{
			selector: '.highlight',
			style: { opacity: 1, width: 2.6, 'border-color': p.focusRing, 'z-index': 20 }
		},
		{ selector: `edge.${HOVERED_CLASS}`, style: { width: 2.6, 'z-index': 25 } },
		// A lifted former line stays thinner than a current one, so it never reads as current.
		{ selector: `edge.former.highlight, edge.former.${HOVERED_CLASS}`, style: { width: 1.8 } },
		{
			selector: `edge.highlight, edge.onpath, edge.${HOVERED_CLASS}`,
			style: { 'text-opacity': 1 }
		},
		// In the tree the roles under names say what line names would, so lines stay unnamed until Labels is on.
		...(tree && !options.edgeLabels ? [{ selector: 'edge', style: { 'text-opacity': 0 } }] : []),
		// Selection is a filled halo, the cursor a dashed ring: two shapes, so they never read as one without colour.
		{
			selector: 'node.selected',
			style: {
				'border-color': p.focusRing,
				'border-width': 4,
				'underlay-color': p.focusRing,
				'underlay-opacity': 0.3,
				'underlay-padding': 8,
				'underlay-shape': 'ellipse'
			}
		},
		{
			selector: `node.${CURSOR_CLASS}`,
			style: {
				'outline-color': p.focusRing,
				'outline-width': 3,
				'outline-style': 'dashed',
				'outline-offset': 5,
				'outline-opacity': 1
			}
		},
		{ selector: '.faded', style: { opacity: 0.12 } },
		// Stepping onto a faded node lifts it, or the ring would fade with it.
		{ selector: `node.faded.${CURSOR_CLASS}`, style: { opacity: 1 } },
		// A tucked line shows only while its node is selected or it is on a traced path.
		{ selector: `edge.${TUCKED_CLASS}`, style: { display: 'none' } },
		{
			selector: `edge.${TUCKED_CLASS}.highlight, edge.${TUCKED_CLASS}.onpath`,
			style: { display: 'element' }
		},
		{ selector: '.filtered-out', style: { display: 'none' } },
		{ selector: `edge.${DRAGGED_LINE_CLASS}`, style: { display: 'none' } },
		// Split by kind: `width` is a line's thickness but a node's size.
		{
			selector: 'edge.onpath',
			style: { opacity: 1, width: 3, ...lineColour(p.lines.path), 'z-index': 30 }
		},
		{
			selector: 'node.onpath',
			style: { opacity: 1, 'border-color': p.lines.path, 'border-width': 5, 'z-index': 30 }
		},
		...parentKindStates(context)
	];
}

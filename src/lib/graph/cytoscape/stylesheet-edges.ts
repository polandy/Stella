import { RELATIONSHIP_CATEGORIES } from '../../relationships/categories';
import { LABEL_MIN_ZOOMED_FONT_SIZE, SMALLEST_LABEL_FONT_SIZE } from '../layout/legibility';
import { BOW_FIELD, BOWED_CLASS, DOTTED_CLASS, ROUTE_FIELDS, ROUTED_CLASS } from './canvas-classes';
import { parentKindStyles } from './stylesheet-parent-kinds';
import type { CyStyle, StyleContext, StyledElement } from './stylesheet';

/** Clear of the disc's rim below and of the bar above, which is never closer than about twice this. */
const ROUTE_NAME_OFFSET = 22;

/** Each line is drawn in one colour, its arrowhead included (docs/dev/05 §5.8). */
export const lineColour = (hex: string) => ({ 'line-color': hex, 'target-arrow-color': hex });

export function edgeStyles(context: StyleContext): CyStyle[] {
	const { p, options, transition } = context;
	// A routed line reads its bends and ends off its own data (`segments.ts`).
	const field = (name: string) => (ele: StyledElement) => ele.data(name);
	const nameAt = (end: 'source' | 'target') => (ele: StyledElement) =>
		ele.data(ROUTE_FIELDS.nameEnd) === end ? String(ele.data('label') ?? '') : '';

	return [
		// Opaque on purpose: line colours are deepened to clear 3:1, and see-through would undo that.
		{
			selector: 'edge',
			style: {
				width: 1.6,
				'curve-style': 'bezier',
				...lineColour(p.lines.categories.other),
				// Named all at once only on request (`edgeLabels`); otherwise while highlighted, hovered or traced.
				label: 'data(label)',
				'text-opacity': options.edgeLabels ? 1 : 0,
				'min-zoomed-font-size': LABEL_MIN_ZOOMED_FONT_SIZE,
				color: p.fgMuted,
				'font-size': SMALLEST_LABEL_FONT_SIZE,
				'font-family': p.fontSans,
				'text-background-color': p.bg,
				'text-background-opacity': 0.92,
				'text-background-shape': 'roundrectangle',
				'text-background-padding': '3px',
				// Upright, so a line's name reads without tilting the head.
				'text-rotation': 'none',
				'transition-property': 'opacity, width, line-color',
				'transition-duration': transition
			}
		},
		// Lines take the canvas-safe depth of their token: an edge carries its category alone.
		{ selector: 'edge[category = "family"]', style: lineColour(p.lines.categories.family) },
		{ selector: 'edge[category = "romantic"]', style: lineColour(p.lines.categories.romantic) },
		{ selector: 'edge[category = "social"]', style: lineColour(p.lines.categories.social) },
		{
			selector: 'edge[category = "professional"]',
			style: lineColour(p.lines.categories.professional)
		},
		{
			selector: 'edge[kind = "membership"]',
			style: {
				...lineColour(p.lines.membership),
				'line-style': 'dashed',
				'line-dash-pattern': [4, 4]
			}
		},
		// Inferred, so lighter: thinner and dotted rather than see-through, which keeps it at 3:1.
		{
			selector: 'edge[kind = "kinship"]',
			style: { ...lineColour(p.lines.kinship), 'line-style': 'dotted', width: 1.2 }
		},
		// Dotted, so a row line never reads as a siblings' bar.
		{ selector: `edge.${DOTTED_CLASS}`, style: { 'line-style': 'dotted', width: 1.2 } },
		// Former: muted, thinner and dashed longer than a circle's line; its name says so too (docs/dev/02 §2.7).
		{
			selector: 'edge.former',
			style: { width: 1.2, 'line-style': 'dashed', 'line-dash-pattern': [9, 4] }
		},
		...RELATIONSHIP_CATEGORIES.map((c) => ({
			selector: `edge.former[category = "${c}"]`,
			style: lineColour(p.lines.former[c])
		})),
		...parentKindStyles(context),
		{
			selector: 'edge[directed = 1]',
			style: { 'target-arrow-shape': 'triangle', 'arrow-scale': 0.8 }
		},
		// A bundle (docs/dev/02 §2.7): thicker the more it carries, always saying how many.
		{
			selector: 'edge.bundle',
			style: { width: 'mapData(count, 2, 12, 3, 7)', 'text-opacity': 1 }
		},
		// Bent around whoever stands in its way; the controller sets the bow.
		{
			selector: `edge.${BOWED_CLASS}`,
			style: {
				'curve-style': 'unbundled-bezier',
				'control-point-distances': `data(${BOW_FIELD})`,
				'control-point-weights': 0.5
			}
		},
		// Routed at right angles through the controller's bends; up and down say who is whose parent, so no arrowhead.
		{
			selector: `edge.${ROUTED_CLASS}`,
			style: {
				'curve-style': 'segments',
				// Bends measured from node centres; Cytoscape's default measures from the borders.
				'edge-distances': 'node-position',
				'segment-weights': field(ROUTE_FIELDS.weights),
				'segment-distances': field(ROUTE_FIELDS.distances),
				'source-endpoint': field(ROUTE_FIELDS.sourceEndpoint),
				'target-endpoint': field(ROUTE_FIELDS.targetEndpoint),
				'target-arrow-shape': 'none',
				// Named on its last drop only: the middle may be a shared bar, and both parents' lines share the drop.
				label: '',
				'source-label': nameAt('source'),
				'target-label': nameAt('target'),
				'source-text-offset': ROUTE_NAME_OFFSET,
				'target-text-offset': ROUTE_NAME_OFFSET,
				'source-text-rotation': 'none',
				'target-text-rotation': 'none'
			}
		}
	];
}

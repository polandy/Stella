import { expect, type Locator, type Page } from '@playwright/test';

// The canvas has no DOM, so these read the renderer's own state through Cytoscape's instance; one copy so the explorer and embedded map agree (docs/dev/05 §5.8).

/** The slice of the Cytoscape instance these helpers read from the page. */
export interface CyForTests {
	$id(id: string): {
		empty(): boolean;
		hasClass(name: string): boolean;
		renderedPosition(): { x: number; y: number };
	};
	$(selector: string): { map(fn: (edge: { data(key: string): string }) => string): string[] };
}

export type NodeState = 'absent' | 'filtered-out' | 'drawn';

export interface DrawnNode {
	state: NodeState;
	/** Page coordinates of the node's centre, or null when it is not drawn. */
	point: { x: number; y: number } | null;
}

/** What the renderer is doing with one node right now. */
export async function drawnNode(page: Page, id: string): Promise<DrawnNode> {
	return page.evaluate((nodeId) => {
		let el: HTMLElement | null = document.querySelector('canvas');
		while (el && !('_cyreg' in el)) el = el.parentElement;
		const cy = el ? (el as unknown as { _cyreg: { cy: CyForTests } })._cyreg.cy : null;
		if (!cy || !el) return { state: 'absent' as const, point: null };
		const node = cy.$id(nodeId);
		if (node.empty()) return { state: 'absent' as const, point: null };
		const box = el.getBoundingClientRect();
		const p = node.renderedPosition();
		return node.hasClass('filtered-out')
			? { state: 'filtered-out' as const, point: null }
			: { state: 'drawn' as const, point: { x: box.x + p.x, y: box.y + p.y } };
	}, id);
}

export const stateOf = async (page: Page, id: string) => (await drawnNode(page, id)).state;

/** What the renderer is doing with one line right now, by the same reading as a node. */
export async function lineStateOf(page: Page, id: string): Promise<NodeState> {
	return page.evaluate((edgeId) => {
		let el: HTMLElement | null = document.querySelector('canvas');
		while (el && !('_cyreg' in el)) el = el.parentElement;
		const cy = el ? (el as unknown as { _cyreg: { cy: CyForTests } })._cyreg.cy : null;
		if (!cy) return 'absent' as const;
		const edge = cy.$id(edgeId);
		if (edge.empty()) return 'absent' as const;
		return edge.hasClass('filtered-out') ? ('filtered-out' as const) : ('drawn' as const);
	}, id);
}

/** A derived kinship line's id, which is the same whichever of the pair is named first. */
export const kinshipLineId = (a: string, b: string) => (a < b ? `kin:${a}:${b}` : `kin:${b}:${a}`);

/** Clicks a node where the renderer has actually drawn it. */
export async function clickNode(page: Page, id: string): Promise<void> {
	const { point } = await drawnNode(page, id);
	if (!point) throw new Error(`the explorer is not drawing ${id}, so it cannot be clicked`);
	await awaitHitTestable(page, point);
	const onTop = await elementOnTopOf(page, id);
	if (onTop !== id) {
		throw new Error(
			`${onTop ?? 'nothing'} is on top where the explorer draws ${id}, so a tap there would not reach ${id}`
		);
	}
	await page.mouse.click(point.x, point.y);
}

/** A layout may stack nodes, so asking first turns a misplaced tap into a loud failure naming both. */
async function elementOnTopOf(page: Page, id: string): Promise<string | null> {
	return page.evaluate((nodeId) => {
		type Core = {
			$id(id: string): { position(): { x: number; y: number } };
			renderer(): {
				findNearestElement(
					x: number,
					y: number,
					interactive: boolean,
					touch: boolean
				): { id(): string } | undefined;
			};
		};
		let el: HTMLElement | null = document.querySelector('canvas');
		while (el && !('_cyreg' in el)) el = el.parentElement;
		const cy = (el as unknown as { _cyreg: { cy: Core } })._cyreg.cy;
		const { x, y } = cy.$id(nodeId).position();
		return cy.renderer().findNearestElement(x, y, true, false)?.id() ?? null;
	}, id);
}

/** Chromium's hit-test tree can lag a DOM change; raw canvas coordinates get no actionability wait, so this asks; a timeout is left to the click. */
async function awaitHitTestable(page: Page, point: { x: number; y: number }): Promise<void> {
	await page
		.waitForFunction(
			([x, y]) => {
				const el = document.elementFromPoint(x, y);
				return !!el && el !== document.documentElement && el !== document.body;
			},
			[point.x, point.y],
			{ timeout: 2000 }
		)
		.catch(() => {});
}

/** Members and lines cross the frame, so a spot where the frame is on top is asked of the hit test. */
export async function clickFrame(page: Page, id: string) {
	const at = await page.evaluate((frameId) => {
		type Box = { x1: number; y1: number; x2: number; y2: number };
		type Core = {
			$id(id: string): { renderedBoundingBox(o: object): Box };
			pan(): { x: number; y: number };
			zoom(): number;
			renderer(): {
				findNearestElement(
					x: number,
					y: number,
					interactive: boolean,
					touch: boolean
				): { id(): string } | undefined;
			};
		};
		let el: HTMLElement | null = document.querySelector('canvas');
		while (el && !('_cyreg' in el)) el = el.parentElement;
		const cy = (el as unknown as { _cyreg: { cy: Core } })._cyreg.cy;
		const box = el!.getBoundingClientRect();
		const bb = cy.$id(frameId).renderedBoundingBox({ includeLabels: false });
		const [pan, zoom] = [cy.pan(), cy.zoom()];
		const STEPS = 12;
		for (let i = 1; i < STEPS; i++) {
			for (let j = 1; j < STEPS; j++) {
				const x = bb.x1 + ((bb.x2 - bb.x1) * i) / STEPS;
				const y = bb.y1 + ((bb.y2 - bb.y1) * j) / STEPS;
				const hit = cy
					.renderer()
					.findNearestElement((x - pan.x) / zoom, (y - pan.y) / zoom, true, false);
				if (hit?.id() !== frameId) continue;
				const point = { x: box.left + x, y: box.top + y };
				if (document.elementFromPoint(point.x, point.y)?.tagName.toLowerCase() === 'canvas') {
					return point;
				}
			}
		}
		return null;
	}, id);
	if (!at) throw new Error(`nowhere on the frame ${id} is the frame itself on top`);
	await page.mouse.click(at.x, at.y);
}

/** The names on the lines the renderer is currently emphasising. */
export async function highlightedLabels(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		let el: HTMLElement | null = document.querySelector('canvas');
		while (el && !('_cyreg' in el)) el = el.parentElement;
		const cy = el ? (el as unknown as { _cyreg: { cy: CyForTests } })._cyreg.cy : null;
		return cy ? cy.$('edge.highlight').map((edge) => edge.data('label')) : [];
	});
}

/** A node's place in the renderer's own model coordinates. */
type ModelPoint = { x: number; y: number };

/** Model coordinates, untouched by zoom or pan, so a view stepping back does not read as the map moving. */
export async function arrangement(page: Page): Promise<Map<string, ModelPoint>> {
	const entries = await page.evaluate(() => {
		type Node = { id(): string; position(): { x: number; y: number } };
		let el: HTMLElement | null = document.querySelector('canvas');
		while (el && !('_cyreg' in el)) el = el.parentElement;
		const registry = el as unknown as {
			_cyreg?: { cy: { nodes(): Node[] & { map: Node[]['map'] } } };
		};
		const cy = registry?._cyreg?.cy;
		if (!cy) return [];
		return cy.nodes().map((n) => [n.id(), { ...n.position() }] as const);
	});
	return new Map(entries);
}

/** Waits for the renderer's own signal that its layout has stopped moving the nodes. */
export async function settled(page: Page): Promise<void> {
	await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout', 'settled');
}

/** Picked by what is drawn rather than by a person the seed might one day relate differently. */
export async function ringsOnCanvas(page: Page, centerId: string): Promise<Map<string, number>> {
	const pairs = await page.evaluate((center) => {
		let el: HTMLElement | null = document.querySelector('canvas');
		while (el && !('_cyreg' in el)) el = el.parentElement;
		const cy = el
			? (
					el as unknown as {
						_cyreg: {
							cy: {
								edges(): { map(fn: (e: { data(k: string): string }) => string[]): string[][] };
							};
						};
					}
				)._cyreg.cy
			: null;
		if (!cy) return [] as [string, number][];

		const neighbours = new Map<string, string[]>();
		const link = (from: string, to: string) => {
			const list = neighbours.get(from);
			if (list) list.push(to);
			else neighbours.set(from, [to]);
		};
		for (const [source, target] of cy.edges().map((e) => [e.data('source'), e.data('target')])) {
			link(source, target);
			link(target, source);
		}

		const rings = new Map<string, number>([[center, 0]]);
		let frontier = [center];
		for (let ring = 1; frontier.length > 0; ring++) {
			const next: string[] = [];
			for (const id of frontier) {
				for (const neighbour of neighbours.get(id) ?? []) {
					if (rings.has(neighbour)) continue;
					rings.set(neighbour, ring);
					next.push(neighbour);
				}
			}
			frontier = next;
		}
		return [...rings] as [string, number][];
	}, centerId);
	return new Map(pairs);
}

/** The toolbar and peek panel float over the drawing, so a target is picked that can actually be clicked. */
export async function firstClickableNode(page: Page, ids: string[]): Promise<string | null> {
	const owners = await nodeOwners(page, ids);
	return ids.find((id) => owners[id] === 'canvas') ?? null;
}

/** `canvas`, the covering element, `undrawn` or `offscreen`, so a failure says what was in the way. */
export async function nodeOwners(page: Page, ids: string[]): Promise<Record<string, string>> {
	const owners: Record<string, string> = {};
	for (const id of ids) {
		const { point } = await drawnNode(page, id);
		if (!point) {
			owners[id] = 'undrawn';
			continue;
		}
		// An offscreen point never resolves through elementFromPoint, so waiting would burn the whole timeout.
		const offscreen = await page.evaluate(
			(p) => p.x < 0 || p.y < 0 || p.x > innerWidth || p.y > innerHeight,
			point
		);
		if (offscreen) {
			owners[id] = 'offscreen';
			continue;
		}
		await awaitHitTestable(page, point);
		owners[id] = await page.evaluate((p) => {
			const el = document.elementFromPoint(p.x, p.y);
			return el ? el.tagName.toLowerCase() : 'nothing';
		}, point);
	}
	return owners;
}

/** The line kinds are its checkbox items (docs/dev/05 §5.8); an open menu is left open, not toggled shut. */
export async function filterMenu(scope: Page | Locator): Promise<Locator> {
	const menu = scope.getByRole('menu', { name: /^Filter/ });
	if (!(await menu.isVisible())) await scope.getByRole('button', { name: /^Filter/ }).click();
	await expect(menu).toBeVisible();
	return menu;
}

/** Chooses an arrangement from the toolbar's Arrange menu, which closes on the choice. */
export async function arrangeBy(scope: Page | Locator, name: string): Promise<void> {
	await scope.getByRole('button', { name: /^Arrange:/ }).click();
	await scope.getByRole('menuitemradio', { name: new RegExp(`^${name}`) }).click();
}

/** Reads the running Cytoscape core off the page, for the few questions the helpers above do not ask. */
type CoreQuery<T> = (cy: {
	nodes(selector?: string): {
		map<R>(
			fn: (n: {
				id(): string;
				data(key: string): string;
				hasClass(name: string): boolean;
				boundingBox(options: object): { x1: number; y1: number; x2: number; y2: number };
			}) => R
		): R[];
	};
	edges(selector?: string): { length: number };
}) => T;

async function askCore<T>(page: Page, query: CoreQuery<T>): Promise<T> {
	return page.evaluate((source) => {
		let el: HTMLElement | null = document.querySelector('canvas');
		while (el && !('_cyreg' in el)) el = el.parentElement;
		const cy = (el as unknown as { _cyreg: { cy: unknown } })._cyreg.cy;
		return new Function('cy', `return (${source})(cy)`)(cy);
	}, query.toString()) as Promise<T>;
}

/** How many lines an arrangement has bent around somebody standing in their way. */
export const bowedLines = (page: Page) => askCore(page, (cy) => cy.edges('.bowed').length);

/** How many lines the family tree draws at right angles (docs/dev/05 §5.8). */
export const routedLines = (page: Page) => askCore(page, (cy) => cy.edges('.routed').length);

/** The ids of the circles on the canvas. */
export const circlesOnCanvas = (page: Page) =>
	askCore(page, (cy) => cy.nodes('[kind = "circle"]').map((n) => n.id()));

/** Boxes include the name; empty is what an arrangement owes the reader. */
export const overlappingNodes = (page: Page) =>
	askCore(page, (cy) => {
		const boxes = cy
			.nodes()
			.map((n) => ({
				id: n.id(),
				hidden: n.hasClass('filtered-out'),
				box: n.boundingBox({ includeLabels: true })
			}))
			.filter((n) => !n.hidden);
		const pairs: string[] = [];
		for (let i = 0; i < boxes.length; i++) {
			for (let j = i + 1; j < boxes.length; j++) {
				const [a, b] = [boxes[i].box, boxes[j].box];
				if (a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2) {
					pairs.push(`${boxes[i].id} × ${boxes[j].id}`);
				}
			}
		}
		return pairs;
	});

/** The core as the reading helpers below ask it, with an element's computed style. */
type StyledCore = {
	$id(id: string): { empty(): boolean; style(name: string): string };
	edges(selector?: string): StyledEdge[] & { filter(fn: (e: StyledEdge) => boolean): StyledEdge[] };
	nodes(selector?: string): StyledNode[] & { filter(fn: (n: StyledNode) => boolean): StyledNode[] };
	renderer(): { eleTextBiggerThanMin(ele: StyledNode): boolean };
};
type StyledEdge = { data(key: string): string; style(name: string): string };
type StyledNode = { id(): string; hasClass(name: string): boolean; style(name: string): string };

/** As the stylesheet computes them, not as the model holds them; empty when the node is not drawn. */
export async function nodeLabel(page: Page, id: string): Promise<string> {
	return page.evaluate((nodeId) => {
		let el: HTMLElement | null = document.querySelector('canvas');
		while (el && !('_cyreg' in el)) el = el.parentElement;
		const cy = (el as unknown as { _cyreg: { cy: StyledCore } })._cyreg.cy;
		const node = cy.$id(nodeId);
		return node.empty() ? '' : node.style('label');
	}, id);
}

/** A routed line is named at one end, and its name shows only while its text is opaque. */
export async function routedLineNames(page: Page): Promise<{ routed: number; named: number }> {
	return page.evaluate(() => {
		let el: HTMLElement | null = document.querySelector('canvas');
		while (el && !('_cyreg' in el)) el = el.parentElement;
		const cy = (el as unknown as { _cyreg: { cy: StyledCore } })._cyreg.cy;
		const routed = cy.edges('.routed').filter((e) => e.style('display') !== 'none');
		const named = routed.filter(
			(e) =>
				Number(e.style('text-opacity')) > 0 &&
				(e.style('source-label') !== '' || e.style('target-label') !== '')
		);
		return { routed: routed.length, named: named.length };
	});
}

/** Cytoscape skips a label under `min-zoomed-font-size`; this asks it that very question. */
export async function namesNotDrawn(page: Page): Promise<{ named: number; undrawn: string[] }> {
	return page.evaluate(() => {
		let el: HTMLElement | null = document.querySelector('canvas');
		while (el && !('_cyreg' in el)) el = el.parentElement;
		const cy = (el as unknown as { _cyreg: { cy: StyledCore } })._cyreg.cy;
		const named = cy
			.nodes('node.person, node.circle')
			.filter((n) => !n.hasClass('filtered-out') && n.style('label') !== '');
		const undrawn = named.filter((n) => !cy.renderer().eleTextBiggerThanMin(n)).map((n) => n.id());
		return { named: named.length, undrawn };
	});
}

/** How many lines between these two the renderer draws right now. */
export async function linesShownBetween(page: Page, a: string, b: string): Promise<number> {
	return page.evaluate(
		([x, y]) => {
			let el: HTMLElement | null = document.querySelector('canvas');
			while (el && !('_cyreg' in el)) el = el.parentElement;
			const cy = (el as unknown as { _cyreg: { cy: StyledCore } })._cyreg.cy;
			return cy
				.edges()
				.filter(
					(e) =>
						((e.data('source') === x && e.data('target') === y) ||
							(e.data('source') === y && e.data('target') === x)) &&
						e.style('display') !== 'none'
				).length;
		},
		[a, b] as const
	);
}

<script lang="ts">
	import type { Snippet } from 'svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import DeceasedMark from '#lib/components/person/DeceasedMark.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { treeRoleWords } from '#lib/graph/edge-words.js';
	import type { GraphModel } from '#lib/graph/model/types.js';
	import { NODE_RADIUS, SLOT_WIDTH, type PhoneTree, type TreeNode } from '#lib/graph/phone-tree.js';
	import {
		elbowPath,
		linkStyle,
		roleLines,
		ROLE_CHARS,
		ROLE_LINE_HEIGHT
	} from '#lib/graph/phone-view.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { thumbnailUrl } from '#lib/media/urls.js';
	import { initials } from '#lib/people/avatar.js';
	import { contactSectionPath } from '#lib/people/sections.js';

	// The closest family of one person, drawn for a phone (docs/dev/design/screens/graph.md).

	interface Props {
		graph: GraphModel;
		tree: PhoneTree;
		centerId: string;
		/** The centre is the member's own person. */
		mine: boolean;
		/** The person search the *Centre* chip opens, its field labelled by `id`; `close` puts it away. */
		picker: Snippet<[id: string, close: () => void]>;
	}
	let { graph, tree, centerId, mine, picker }: Props = $props();

	const t = useTranslate();
	const uid = $props.id();

	const people = $derived(graph.nodes.filter((n) => n.kind === 'person'));
	const centre = $derived(people.find((p) => p.id === centerId));
	const firstName = $derived(centre?.shortName ?? centre?.label ?? '');
	const places = $derived(new Map(tree.nodes.map((n) => [n.id, n])));
	const links = $derived(
		tree.links.flatMap((link) => {
			const from = places.get(link.from);
			const to = places.get(link.to);
			return from && to ? [{ ...link, from, to }] : [];
		})
	);
	let picking = $state(false);

	const roleOf = (node: Pick<TreeNode, 'role'>) =>
		node.role ? (treeRoleWords(t, node.role) ?? '') : '';

	/** The dagger is drawn for the eye only; a screen reader hears the word. */
	const spokenName = (person: { fullName: string; deceased?: boolean }) =>
		person.deceased ? t('relationships.deceasedName', { name: person.fullName }) : person.fullName;

	function nameAndRole(node: TreeNode): string {
		const role = roleOf(node);
		const name = spokenName(node);
		return role ? t('graph.tree.node', { name, role }) : name;
	}

	const focusSearch = (host: HTMLElement) => host.querySelector('input')?.focus();
</script>

<div class="mx-auto flex w-full max-w-[26rem] flex-col gap-4 p-4">
	<section class="rounded-app border border-border bg-card" aria-labelledby="{uid}-title">
		<div class="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
			<h2 id="{uid}-title" class="font-semibold text-fg">
				{mine ? t('graph.tree.aroundYou') : t('graph.tree.around', { name: firstName })}
			</h2>
			<button
				type="button"
				aria-expanded={picking}
				onclick={() => (picking = !picking)}
				class="inline-flex min-h-11 items-center gap-1 rounded-full border border-border bg-bg px-3 text-sm font-medium text-fg"
			>
				{t('graph.tree.centre', { name: firstName })}<Icon name="expand" size={14} />
			</button>
		</div>
		{#if picking}
			<div class="px-4 pt-2" {@attach focusSearch}>
				<label class="sr-only" for="{uid}-centre">{t('graph.find')}</label>
				{@render picker(`${uid}-centre`, () => (picking = false))}
			</div>
		{/if}

		<!-- No side padding: at 320 px every pixel keeps the names at 12 px or more. -->
		<svg
			viewBox="0 0 {tree.width} {tree.height}"
			class="block h-auto w-full"
			role="group"
			aria-label={t('graph.tree.label', { name: firstName })}
		>
			{#each links as link (`${link.kind}:${link.from.id}:${link.to.id}`)}
				{@const style = linkStyle(link)}
				<path
					d={link.kind === 'parent'
						? elbowPath(link.from, link.to, roleLines(roleOf(link.from)).length)
						: `M${link.from.x} ${link.from.y}L${link.to.x} ${link.to.y}`}
					fill="none"
					stroke={style.stroke}
					stroke-width="2"
					stroke-dasharray={style.dash}
					opacity={style.opacity}
				/>
			{/each}
			{#each tree.nodes as node (node.id)}
				<a href="/contacts/{node.id}" aria-label={nameAndRole(node)} class="node">
					<g opacity={node.deceased ? 0.7 : 1}>
						<rect
							x={node.x - SLOT_WIDTH / 2 + 2}
							y={node.y - NODE_RADIUS - 4}
							width={SLOT_WIDTH - 4}
							height="106"
							rx="8"
							class="focus"
						/>
						<circle cx={node.x} cy={node.y} r={NODE_RADIUS} fill="var(--bg-sunken)" />
						<text x={node.x} y={node.y + 5} class="initial">{initials(node.fullName)}</text>
						{#if node.avatarPhotoId}
							<clipPath id="{uid}-{node.id}">
								<circle cx={node.x} cy={node.y} r={NODE_RADIUS} />
							</clipPath>
							<!-- A photo that fails to load draws nothing, which leaves the initials. -->
							<image
								href={thumbnailUrl(node.avatarPhotoId)}
								x={node.x - NODE_RADIUS}
								y={node.y - NODE_RADIUS}
								width={NODE_RADIUS * 2}
								height={NODE_RADIUS * 2}
								preserveAspectRatio="xMidYMid slice"
								clip-path="url(#{uid}-{node.id})"
							/>
						{/if}
						{#if node.centre}
							<circle
								cx={node.x}
								cy={node.y}
								r={NODE_RADIUS + 1.5}
								fill="none"
								stroke="var(--primary)"
								stroke-width="3"
							/>
						{/if}
						<text x={node.x} y={node.y + 40} class="who">{node.name}</text>
						{#each roleLines(roleOf(node)) as line, index (index)}
							<text
								x={node.x}
								y={node.y + 57 + index * ROLE_LINE_HEIGHT}
								class="role"
								textLength={line.length > ROLE_CHARS ? SLOT_WIDTH - 4 : undefined}
								lengthAdjust="spacingAndGlyphs"
							>
								{line}
							</text>
						{/each}
					</g>
				</a>
			{/each}
		</svg>

		{#if tree.nodes.length > 1}
			<p class="px-4 pb-3 text-sm text-fg-muted">{t('graph.tree.hint')}</p>
		{:else}
			<div class="flex flex-col items-start gap-2 px-4 pb-3">
				<p class="text-sm text-fg-muted">{t('graph.tree.alone', { name: firstName })}</p>
				<Button href={contactSectionPath(centerId, 'relationships')}>
					{t('graph.tree.addRelationship')}
				</Button>
			</div>
		{/if}
	</section>

	{#if tree.outside.length > 0}
		<section
			class="rounded-app border border-border bg-card px-4 py-3"
			data-testid="phone-tree-outside"
		>
			<h2 class="font-semibold text-fg">
				{t('graph.tree.outside')}
				<span class="font-normal text-fg-muted">{tree.outside.length}</span>
			</h2>
			<ul>
				{#each tree.outside as person (person.id)}
					<li>
						<a href="/contacts/{person.id}" class="flex min-h-11 items-center gap-2">
							<Avatar
								id={person.id}
								name={person.fullName}
								avatarPhotoId={people.find((p) => p.id === person.id)?.avatarPhotoId ?? null}
								size={28}
							/>
							<span class="min-w-0 flex-1 break-words text-fg">
								<span aria-hidden={person.deceased}
									>{person.fullName}{#if person.deceased}<DeceasedMark />{/if}</span
								>
								{#if person.deceased}<span class="sr-only">{spokenName(person)}</span>{/if}
							</span>
							<span class="text-right text-sm text-fg-muted">{roleOf(person)}</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<Button href="/graph?center={centerId}&full=1" class="w-full justify-center">
		{t('graph.tree.openFull')}
	</Button>
</div>

<style>
	text {
		text-anchor: middle;
		/* A halo, so a line passing behind a name leaves it readable. */
		paint-order: stroke;
		stroke: var(--card);
		stroke-width: 4px;
		stroke-linejoin: round;
	}
	.initial {
		font-size: 15px;
		fill: var(--fg);
		stroke: none;
	}
	.who {
		font-size: 15px;
		font-weight: 600;
		fill: var(--fg);
	}
	.role {
		font-size: 14px;
		fill: var(--fg-muted);
	}
	.focus {
		fill: transparent;
	}
	.node:focus-visible {
		outline: none;
	}
	.node:focus-visible .focus {
		stroke: var(--primary);
		stroke-width: 2px;
	}
</style>

<script lang="ts">
	import { issueCommand } from '#lib/commands/issue.svelte.js';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import KinSuggestions from '#lib/components/people/KinSuggestions.svelte';
	import { enhance } from '#lib/forms/enhance.js';
	import { invalidateAll } from '$app/navigation';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { keepable } from '#lib/pwa/keepable.js';
	import { answerKey } from '#lib/relationships/answer-key.js';
	import type { AnsweredClaims } from '#lib/relationships/answered.js';
	import { parentsOnRecord } from '#lib/relationships/multi-pick.js';
	import { CURRENT_RELATIONSHIP_STATUS } from '#lib/relationships/status.js';
	import { PARENT_CHILD_TYPE_KEY } from '#lib/relationships/type-keys.js';
	import { encodeRelationshipChoice } from '#lib/relationships/type-options.js';
	import { WORKED_OUT } from '#lib/relationships/people-groups.js';
	import { addAllBatches, type AddAllBatch } from '#lib/suggestions/add-all.js';
	import { claimEndpoints, confirmedClaimFor, directClaimFor } from '#lib/kinship/claims.js';
	import { directClaimLabel, kinshipLabel } from '#lib/kinship/labels.js';
	import { usePending } from '#lib/sync/context.svelte.js';
	import { trackPending } from '#lib/sync/pending.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import DeceasedMark from './DeceasedMark.svelte';
	import { announceSavedBatch, relationshipIdsOf } from './saved-batch';
	import type { PersonPageData } from './types';

	// What the relationships card works out (docs/dev/02 §2.4.1): implied links, the on-demand review and derived kin.
	let {
		data,
		editing,
		kinShown
	}: {
		data: PersonPageData;
		/** The card's edit mode, which also puts *Confirm* on every worked-out relative. */
		editing: boolean;
		/** How many worked-out relatives the card's fold shows: all of them, or none (`foldPeople`). */
		kinShown: number;
	} = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const c = $derived(data.contact);
	const removals = useRemovals();
	// The shell's one activity indicator, which every change to the graph reports to (docs/dev/05 §5.7).
	const graphPending = usePending();
	const shownKin = $derived(data.derivedKin.slice(0, kinShown));
	// A worked-out relative is often on the map too, wearing their face there.
	const photoById = $derived(
		new Map(data.graph.nodes.map((node) => [node.id, node.avatarPhotoId ?? null]))
	);

	// Confirming reloads the data instead of following the no-script redirect, which would jump to the section anchor.
	const confirmKin = trackPending(graphPending, () => async ({ result, update }) => {
		if (result.type !== 'redirect') return update();
		await invalidateAll();
		removals.notify(t('components.saved'));
	});

	// *Add all* (docs/dev/02 §2.4): the *Also true?* claims one batch can store, from the rows still standing, so an answered one is not sent twice.
	let answered = $state<AnsweredClaims>({});
	/** Batches sent while Stella was out of reach: kept on the device, so not offered again. */
	let keptBatches = $state<string[]>([]);
	const batchKey = (batch: AddAllBatch) =>
		`${batch.side}:${batch.subjectId}:${batch.targetIds.join(',')}`;
	const parentType = $derived(
		data.relationshipTypes.find((type) => type.key === PARENT_CHILD_TYPE_KEY) ?? null
	);
	const batches = $derived(
		parentType
			? addAllBatches(
					data.proposals.filter(
						(s) => s.dismissed === null && !answered[answerKey(s.relation, s.fromId, s.toId)]
					),
					(childId) => parentsOnRecord(data.exclusionFacts, childId)
				).filter((batch) => !keptBatches.includes(batchKey(batch)))
			: []
	);
	/** Everyone a proposal names, by id, for the batch's sentence. */
	const proposedName = (id: string) =>
		data.proposals.find((s) => s.fromId === id)?.fromName ??
		data.proposals.find((s) => s.toId === id)?.toName ??
		'';
	const names = (ids: readonly string[]) =>
		new Intl.ListFormat(i18n.intlLocale, { type: 'conjunction' }).format(ids.map(proposedName));
	const batchSentence = (batch: AddAllBatch) =>
		batch.side === 'reverse'
			? t('contact.relationships.addAllParentsOf', {
					parents: names(batch.targetIds),
					child: proposedName(batch.subjectId)
				})
			: t('contact.relationships.addAllChildrenOf', {
					parent: proposedName(batch.subjectId),
					children: names(batch.targetIds)
				});

	/** One `relationship.addMany`, through the outbox like every adding form: one toast, one *Undo*. */
	const addAll = (batch: AddAllBatch, typeId: string) =>
		keepable(
			{
				toCommand: (_fields, id) =>
					issueCommand({
						id,
						type: 'relationship.addMany',
						payload: {
							contactId: batch.subjectId,
							typeChoice: encodeRelationshipChoice(typeId, batch.side),
							status: CURRENT_RELATIONSHIP_STATUS,
							description: null,
							untilDate: null,
							// Worked-out parents are biological; the kind is set on the row afterwards.
							parentKind: null,
							links: batch.targetIds.map((targetId) => ({ targetId, sinceDate: null }))
						}
					}),
				about: batchSentence(batch),
				errorKey: 'error',
				pending: graphPending,
				onApplied: (result) =>
					announceSavedBatch(
						{ contactId: c.id, removals, pending: graphPending, t },
						relationshipIdsOf(result)
					),
				onKept: () => (keptBatches = [...keptBatches, batchKey(batch)])
			},
			// Every batch is a command, so the plain form post below is only the no-script path.
			() =>
				async ({ update }) =>
					update()
		);
</script>

<!-- Propagation suggestions (docs/dev/02 §2.4.1): each its own confirmation; Stella never writes them by itself. -->
{#if data.proposals.length > 0}
	<div
		class="mt-4 flex flex-col gap-2 rounded-md border border-border-subtle bg-bg-sunken p-3"
		data-testid="kin-proposals"
		data-kin-scope
	>
		<!-- Where focus goes when the last claim here is answered (KinSuggestions). -->
		<h3 class="text-sm font-semibold text-fg" data-kin-heading tabindex="-1">
			{t('contact.relationships.alsoTrue')}
		</h3>
		<KinSuggestions suggestions={data.proposals} propose={data.proposeFor} bind:answered />
		{#if parentType && batches.length > 0}
			<ul
				class="flex list-none flex-col gap-2 border-t border-dashed border-border pt-2"
				data-testid="kin-add-all"
			>
				{#each batches as batch (batchKey(batch))}
					<li class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
						<span class="min-w-0 text-fg-muted">{batchSentence(batch)}</span>
						<!-- Without script this posts to the subject's own page, which stores the batch the same way. -->
						<form
							method="POST"
							action="/contacts/{batch.subjectId}?/addRelationships"
							use:enhance={addAll(batch, parentType.id)}
						>
							<input
								type="hidden"
								name="typeChoice"
								value={encodeRelationshipChoice(parentType.id, batch.side)}
							/>
							<input type="hidden" name="status" value={CURRENT_RELATIONSHIP_STATUS} />
							{#each batch.targetIds as targetId (targetId)}
								<input type="hidden" name="targetId" value={targetId} />
								<input type="hidden" name="sinceDate" value="" />
							{/each}
							<Button variant="primary" size="sm" icon="add">
								{t('contact.relationships.addAll', { count: batch.targetIds.length })}
							</Button>
						</form>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
{/if}

<!-- The on-demand review (docs/dev/02 §2.4.1): the only way to see what follows from old links; it runs nothing until pressed. -->
{#if data.review.open}
	<div
		class="mt-4 flex flex-col gap-3 rounded-md border border-border-subtle bg-bg-sunken p-3"
		data-testid="kin-review"
		data-kin-scope
	>
		<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
			<!-- Where focus goes when the last claim here is answered (KinSuggestions). -->
			<h3 class="text-sm font-semibold text-fg" data-kin-heading tabindex="-1">
				{t('contact.relationships.reviewHeading')}
			</h3>
			<span class="text-xs text-fg-subtle">
				{t('contact.relationships.reviewOpenCount', {
					count: data.review.suggestions.filter((s) => s.dismissed === null).length
				})}
			</span>
		</div>
		{#if data.review.suggestions.length === 0}
			<p class="text-sm text-fg-muted">
				{t('contact.relationships.reviewNothing', { name: c.displayName })}
			</p>
		{:else}
			<KinSuggestions
				suggestions={data.review.suggestions}
				nameOfMember={(id) => data.review.memberNames[id] ?? null}
			/>
		{/if}
	</div>
{/if}

<!-- Derived kinship (docs/dev/02 §2.4.1), stored only on the household's say, kept apart so it never passes for something entered. -->
{#if shownKin.length > 0}
	<div
		class="@container mt-3 border-t border-border-subtle pt-2"
		data-testid="derived-kin"
		data-people-group={WORKED_OUT}
	>
		<!-- Where the fold's collapsed line hands the cursor once it has unfolded the card. -->
		<h3
			class="mb-1 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-fg-subtle uppercase"
			tabindex="-1"
		>
			<Icon name="explore" size={12} />{t('contact.relationships.derived')}
		</h3>
		<!-- Quieter than the entered tiles, so an inference never passes for something typed in. -->
		<ul
			class="grid gap-x-3 {editing
				? 'grid-cols-1 @md:grid-cols-2 @3xl:grid-cols-3'
				: 'grid-cols-2 @lg:grid-cols-3 @3xl:grid-cols-4'}"
		>
			{#each shownKin as kin (kin.personId)}
				<!-- A step term is only what Stella can see, so it is corrected to the likely direct link; every other term is confirmed as is. -->
				{@const claim = directClaimFor(kin.term)}
				{@const confirmed = confirmedClaimFor(kin.term)}
				{@const stored = claim ?? confirmed}
				{@const via =
					kin.via.length > 0
						? t('contact.relationships.via', {
								people: kin.via.join(t('contact.relationships.viaAnd'))
							})
						: null}
				<li class="flex min-w-0 items-center gap-0.5">
					<a
						href="/contacts/{kin.personId}"
						aria-label={kin.deceased
							? t('relationships.deceasedName', { name: kin.displayName })
							: kin.displayName}
						aria-describedby="kin-tile-{kin.personId}"
						class="flex min-w-0 flex-1 items-center gap-2.5 rounded-control px-1 py-1 hover:bg-card-hover"
					>
						<span
							class="shrink-0 rounded-full border border-dashed border-border p-0.5 opacity-75"
							aria-hidden="true"
						>
							<Avatar
								id={kin.personId}
								name={kin.displayName}
								avatarPhotoId={photoById.get(kin.personId) ?? null}
								size={30}
							/>
						</span>
						<span class="flex min-w-0 flex-col">
							<!-- The padding reaches into the gap, where a dagger hangs. -->
							<span class="-mr-3.5 line-clamp-2 pr-3.5 leading-tight break-words text-fg-muted">
								{kin.displayName}{#if kin.deceased}<DeceasedMark />{/if}
							</span>
							<span
								id="kin-tile-{kin.personId}"
								class="truncate text-xs text-fg-subtle"
								title={via ?? undefined}
							>
								{kinshipLabel(t, kin)}{#if via}{' · '}{via}{/if}
							</span>
						</span>
					</a>
					{#if editing && stored}
						{@const ends = claimEndpoints(stored, c.id, kin.personId)}
						<form
							method="POST"
							action="?/addProposedRelationship"
							use:enhance={confirmKin}
							class="shrink-0"
						>
							<input type="hidden" name="fromId" value={ends.fromId} />
							<input type="hidden" name="toId" value={ends.toId} />
							<input type="hidden" name="typeId" value={stored.typeKey} />
							{#if claim}
								<Button variant="ghost" size="sm">{directClaimLabel(t, claim)}</Button>
							{:else}
								<Button
									variant="ghost"
									size="sm"
									title={t('contact.relationships.confirmKinLabel', {
										name: kin.displayName,
										term: kinshipLabel(t, kin)
									})}
								>
									{t('contact.relationships.confirmKin')}
								</Button>
							{/if}
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	</div>
{/if}

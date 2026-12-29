<script lang="ts">
	import { issueCommand } from '#lib/commands/issue.svelte.js';
	import { enhance } from '#lib/forms/enhance.js';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import Button from '#lib/components/ui/Button.svelte';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { discardOrSay } from '#lib/pwa/discard-refusal.js';
	import { keepable } from '#lib/pwa/keepable.js';
	import { outbox } from '#lib/pwa/outbox.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { submitAction } from '#lib/undo/submit-action.js';
	import type { SubmitFunction } from '$app/forms';

	// Booking or ticking an idea (docs/dev/02 §2.27) through the outbox; *Undo* posts the opposite step, or drops one still on the device; done may offer *Write a moment*.
	interface Props {
		plan: { id: string; title: string };
		contactId: string;
		step: 'book' | 'done';
		/** Already taken on this device and not sent yet. */
		kept: boolean;
		/** The box's id, which the row's line names, so the whole line ticks. */
		id?: string;
		/** Home's passed-outing question: the day it asked about, so a moved outing stays untouched. */
		askedOn?: string;
		/** A button saying this instead of the done box, as Home's question asks it. */
		label?: string;
		/** Offered beside *Undo* once it is done: write the moment about it (§2.27.8). */
		writeMoment?: () => void;
	}
	let { plan, contactId, step, kept, id, label, askedOn, writeMoment }: Props = $props();

	const t = useI18n().t;
	const removals = useRemovals();
	let saving = $state(false);
	const UNDO = { book: 'unbookPlan', done: 'reopenPlan' } as const;
	const toast = $derived(
		step === 'book'
			? t('plans.bookedToast', { title: plan.title })
			: t('plans.doneToast', { title: plan.title })
	);

	async function undo() {
		const body = new FormData();
		body.set('planId', plan.id);
		body.set('contactId', contactId);
		try {
			await submitAction(fetch, `${page.url.pathname}?/${UNDO[step]}`, body);
		} catch {
			removals.notify(t('errors.plan.couldNotSave'));
		}
		await invalidateAll();
	}

	const keep = $derived(
		keepable(
			{
				toCommand: (_data, commandId) =>
					issueCommand({
						id: commandId,
						type: step === 'book' ? 'plan.book' : 'plan.done',
						payload: { contactId, planId: plan.id, ...(askedOn ? { askedOn } : {}) }
					}),
				// Shown on Home while it waits: the step names nothing but its idea.
				about: plan.title,
				errorKey: 'planTickError',
				// The rail showing the reason may go with the stale question, so the toast says it too.
				onRefused: async (reason) => {
					removals.notify(reason);
					await invalidateAll();
				},
				onApplied: () => {
					const action =
						step === 'done' && writeMoment
							? { label: t('plans.writeMoment'), run: writeMoment }
							: undefined;
					removals.notify(toast, undo, action);
				},
				onKept: (command) => {
					removals.notify(
						toast,
						() => void discardOrSay(outbox, command.id, (key) => removals.notify(t(key)))
					);
					// The link needs the idea done on Stella's side, so the moment waits for it.
					if (step === 'done' && writeMoment) removals.notify(t('plans.momentOffline'));
				}
			},
			() => {}
		)
	);
	const submit: SubmitFunction = async (input) => {
		saving = true;
		await keep(input);
		saving = false;
	};
</script>

<form
	method="POST"
	action={step === 'book' ? '?/bookPlan' : '?/donePlan'}
	use:enhance={submit}
	class="flex shrink-0 {step === 'done' ? 'pt-0.5' : ''}"
>
	<input type="hidden" name="planId" value={plan.id} />
	<input type="hidden" name="contactId" value={contactId} />
	{#if askedOn}<input type="hidden" name="askedOn" value={askedOn} />{/if}
	{#if step === 'done' && label}
		<Button
			variant="secondary"
			size="sm"
			disabled={saving || kept}
			label={t('plans.tick', { title: plan.title })}
			data-testid="plan-done"
		>
			{label}
		</Button>
	{:else if step === 'done'}
		<!-- On the row's right end, where a right thumb finds it (docs/dev/05 §5.1). -->
		<label class="tap-target flex cursor-pointer">
			<input
				{id}
				type="checkbox"
				checked={saving || kept}
				disabled={saving || kept}
				aria-label={t('plans.tick', { title: plan.title })}
				onchange={(event) => event.currentTarget.form?.requestSubmit()}
				class="size-5 shrink-0"
				data-testid="plan-done"
			/>
		</label>
	{:else}
		<Button
			variant="secondary"
			size="sm"
			disabled={saving || kept}
			label={t('plans.bookLabel', { title: plan.title })}
			data-testid="plan-book"
		>
			{t('plans.book')}
		</Button>
	{/if}
</form>

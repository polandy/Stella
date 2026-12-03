<script lang="ts">
	import { enhance } from '#lib/forms/enhance.js';
	import Button from '#lib/components/ui/Button.svelte';
	import { FIELD } from '#lib/components/ui/field.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';

	// An admin's single-use link (docs/dev/02 §2.1): the token is shown once, right after it is made, as only its hash is kept.
	interface OpenInvitation {
		id: string;
		expiresAt: number;
		createdByName: string;
	}
	let { invitations }: { invitations: OpenInvitation[] } = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const toast = useRemovals();

	let fresh = $state<{ url: string; expiresAt: number } | null>(null);

	const day = (at: number) =>
		new Date(at).toLocaleDateString(i18n.intlLocale, { dateStyle: 'medium' });

	async function copy(url: string) {
		try {
			await navigator.clipboard.writeText(url);
			toast.notify(t('settings.members.invite.copied'));
		} catch {
			// No clipboard here: the field is selected on focus, so the link can still be copied by hand.
		}
	}
</script>

<section class="flex flex-col gap-3" data-testid="invite-section">
	<h2 class="text-sm font-medium text-fg-muted">{t('settings.members.invite.heading')}</h2>
	<div class="flex flex-col gap-3 rounded-app bg-card p-4 shadow-card">
		<p class="text-sm text-fg-muted">{t('settings.members.invite.blurb')}</p>
		<form
			method="POST"
			action="?/invite"
			use:enhance={() =>
				async ({ result, update }) => {
					if (result.type === 'success' && result.data?.invited) {
						const { path, expiresAt } = result.data.invited as { path: string; expiresAt: number };
						fresh = { url: `${location.origin}${path}`, expiresAt };
					}
					await update({ reset: false });
				}}
		>
			<Button variant="primary" size="sm" icon="addPerson">
				{t('settings.members.invite.create')}
			</Button>
		</form>

		{#if fresh}
			<div class="flex flex-col gap-1" data-testid="invite-link">
				<label class="flex flex-col gap-1 text-sm">
					<span class="text-fg-muted">{t('settings.members.invite.linkLabel')}</span>
					<input
						readonly
						value={fresh.url}
						onfocus={(e) => e.currentTarget.select()}
						class="{FIELD} px-3 py-2"
					/>
				</label>
				<p class="text-xs text-fg-subtle">
					{t('settings.members.invite.linkNote', { date: day(fresh.expiresAt) })}
				</p>
				<div>
					<Button variant="ghost" size="sm" type="button" onclick={() => fresh && copy(fresh.url)}>
						{t('settings.members.invite.copy')}
					</Button>
				</div>
			</div>
		{/if}

		{#if invitations.length > 0}
			<div class="flex flex-col">
				<h3 class="text-xs font-medium text-fg-muted">{t('settings.members.invite.open')}</h3>
				<ul data-testid="open-invitations">
					{#each invitations as invitation (invitation.id)}
						<li class="flex items-center gap-3 border-b border-border-subtle py-2 last:border-b-0">
							<span class="min-w-0 flex-1 text-sm text-fg">
								{t('settings.members.invite.openItem', {
									by: invitation.createdByName,
									date: day(invitation.expiresAt)
								})}
							</span>
							<form
								method="POST"
								action="?/revoke"
								use:enhance={() =>
									async ({ result, update }) => {
										if (
											result.type === 'success' ||
											(result.type === 'failure' && result.status === 404)
										) {
											toast.notify(t('settings.members.invite.revoked'));
										}
										await update();
									}}
							>
								<input type="hidden" name="invitationId" value={invitation.id} />
								<Button variant="ghost" size="sm">{t('settings.members.invite.revoke')}</Button>
							</form>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	</div>
</section>

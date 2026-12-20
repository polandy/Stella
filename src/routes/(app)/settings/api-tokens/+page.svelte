<script lang="ts">
	import { FIELD } from '#lib/components/ui/field.js';
	import FormError from '#lib/components/ui/FormError.svelte';
	import { enhance } from '#lib/forms/enhance.js';
	import { page } from '$app/state';
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { browserClipboard, copyText, selectText } from '#lib/ui/clipboard.js';
	import type { ActionData, PageData } from './$types';

	// A new token is shown once, on the answer to the form that made it: the server keeps only its hash (docs/dev/02 §2.16.1).
	let { data, form }: { data: PageData; form: ActionData } = $props();
	const i18n = useI18n();
	const t = i18n.t;

	const INPUT = `${FIELD} px-3 py-2 text-sm`;

	const day = (at: number) =>
		new Date(at).toLocaleDateString(i18n.intlLocale, { dateStyle: 'medium' });

	/** The example request, against this very instance, so it can be pasted as it stands. */
	const example = (token: string) =>
		`curl -H "Authorization: Bearer ${token}" "${page.url.origin}/api/v1/people?q=anna"`;

	const ACCESS_LABEL = {
		read: 'settings.apiTokens.accessRead',
		full: 'settings.apiTokens.accessFull'
	} as const;
	const ACCESS_HINT = {
		read: 'settings.apiTokens.accessReadHint',
		full: 'settings.apiTokens.accessFullHint'
	} as const;

	let copied = $state<'no' | 'yes' | 'failed'>('no');
	let tokenText = $state<HTMLElement>();
	async function copy(token: string) {
		copied = (await copyText(token, browserClipboard())) ? 'yes' : 'failed';
		if (copied === 'failed' && tokenText) selectText(tokenText);
	}
</script>

<svelte:head><title>{t('common.pageTitle', { page: t('settings.api.title') })}</title></svelte:head>

<main class="mx-auto flex w-full max-w-reading flex-col gap-8 px-4 py-6 md:px-6 md:py-10">
	<header class="flex flex-col gap-1">
		<h1 class="text-2xl font-semibold text-fg">{t('settings.api.title')}</h1>
		<p class="text-fg-muted">{t('settings.apiTokens.intro')}</p>
	</header>

	{#if form && 'created' in form && form.created}
		<section
			data-testid="new-token"
			class="flex flex-col gap-3 rounded-app border border-primary bg-primary-soft p-4"
		>
			<h2 class="font-medium text-fg">{t('settings.apiTokens.createdHeading')}</h2>
			<p class="text-sm text-fg-muted">{t('settings.apiTokens.createdHint')}</p>
			<div class="flex flex-wrap items-center gap-2">
				<code
					bind:this={tokenText}
					class="min-w-0 flex-1 rounded-control bg-bg px-3 py-2 text-sm break-all text-fg"
				>
					{form.created.token}
				</code>
				<Button type="button" size="sm" onclick={() => form?.created && copy(form.created.token)}>
					{t(
						copied === 'yes'
							? 'settings.apiTokens.copied'
							: copied === 'failed'
								? 'settings.apiTokens.copyFailed'
								: 'settings.apiTokens.copy'
					)}
				</Button>
			</div>
			<p class="text-sm text-fg-muted">{t('settings.apiTokens.usage')}</p>
			<code class="rounded-control bg-bg px-3 py-2 text-xs break-all text-fg">
				{example(form.created.token)}
			</code>
			<p class="text-sm text-fg-muted">{t('settings.apiTokens.mcp')}</p>
			<code
				data-testid="mcp-address"
				class="rounded-control bg-bg px-3 py-2 text-xs break-all text-fg"
			>
				{`${page.url.origin}/api/v1/mcp`}
			</code>
		</section>
	{/if}

	<section class="flex flex-col gap-3">
		<h2 class="text-sm font-medium text-fg-muted">{t('settings.apiTokens.create')}</h2>
		<form
			method="POST"
			action="?/create"
			use:enhance={() => {
				copied = 'no';
				return ({ update }) => update();
			}}
			class="flex flex-col gap-3 rounded-app bg-card p-4 shadow-card"
		>
			<label class="flex flex-col gap-1 text-sm">
				<span class="font-medium text-fg">{t('settings.apiTokens.name')}</span>
				<input
					name="name"
					required
					maxlength={data.nameMax}
					placeholder={t('settings.apiTokens.namePlaceholder')}
					class={INPUT}
				/>
			</label>
			<label class="flex flex-col gap-1 text-sm">
				<span class="font-medium text-fg">{t('settings.apiTokens.lifetime')}</span>
				<select name="lifetimeDays" class={INPUT}>
					{#each data.lifetimes as days (days)}
						<option value={days} selected={days === data.defaultLifetime}>
							{t('settings.apiTokens.days', { count: days })}
						</option>
					{/each}
				</select>
			</label>
			<fieldset class="flex flex-col gap-2 text-sm">
				<legend class="mb-1 font-medium text-fg">{t('settings.apiTokens.access')}</legend>
				{#each data.accessLevels as level (level)}
					<label class="flex items-start gap-2">
						<input
							type="radio"
							name="access"
							value={level}
							checked={level === data.defaultAccess}
							class="mt-1 accent-primary"
						/>
						<span class="flex flex-col">
							<span class="text-fg">{t(ACCESS_LABEL[level])}</span>
							<span class="text-fg-subtle">{t(ACCESS_HINT[level])}</span>
						</span>
					</label>
				{/each}
				<p data-testid="cloud-note" class="text-fg-muted">{t('settings.apiTokens.cloudNote')}</p>
			</fieldset>
			<FormError message={form && 'error' in form ? form.error : null} variant="inline" />
			<div><Button type="submit">{t('settings.apiTokens.submit')}</Button></div>
		</form>
	</section>

	<section class="flex flex-col gap-3">
		<h2 class="text-sm font-medium text-fg-muted">{t('settings.apiTokens.yours')}</h2>
		{#if form && 'revoked' in form && form.revoked}
			<p class="text-sm text-fg-muted">{form.revoked}</p>
		{/if}
		<div class="rounded-app bg-card p-4 shadow-card">
			{#if data.tokens.length === 0}
				<p class="text-sm text-fg-subtle">{t('settings.apiTokens.none')}</p>
			{:else}
				<ul data-testid="api-tokens" class="flex flex-col divide-y divide-border-subtle">
					{#each data.tokens as token (token.id)}
						<li class="flex items-center gap-3 py-2 text-sm">
							<span class="text-fg-subtle" aria-hidden="true">
								<Icon name="apiToken" size={16} />
							</span>
							<span class="min-w-0 flex-1">
								<span class="block font-medium text-fg">{token.name}</span>
								<span class="block text-fg-subtle">
									{t(ACCESS_LABEL[token.access])}
									·
									{token.expired
										? t('settings.apiTokens.expired', { date: day(token.expiresAt) })
										: t('settings.apiTokens.validUntil', { date: day(token.expiresAt) })}
									·
									{token.lastUsedAt === null
										? t('settings.apiTokens.neverUsed')
										: t('settings.apiTokens.lastUsed', { date: day(token.lastUsedAt) })}
								</span>
							</span>
							<form method="POST" action="?/revoke" use:enhance>
								<input type="hidden" name="tokenId" value={token.id} />
								<Button
									type="submit"
									variant="ghost"
									size="sm"
									aria-label={t('settings.apiTokens.revokeLabel', { name: token.name })}
								>
									{t('settings.apiTokens.revoke')}
								</Button>
							</form>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</section>
</main>

<script lang="ts">
	import FormError from '#lib/components/ui/FormError.svelte';
	import SignOutForm from '#lib/components/shell/SignOutForm.svelte';
	import AssistantSettings from '#lib/components/settings/AssistantSettings.svelte';
	import SettingsLink from '#lib/components/settings/SettingsLink.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import InstallCard from '#lib/components/pwa/InstallCard.svelte';
	import LanguagePicker from '#lib/components/shell/LanguagePicker.svelte';
	import PersonSearchSelect from '#lib/components/people/PersonSearchSelect.svelte';
	import PrivacySettings from '#lib/components/privacy/PrivacySettings.svelte';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { newPersonHref } from '#lib/people/new-person.js';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const i18n = useI18n();
	const t = i18n.t;

	// When the release check last got an answer — shown only when today's attempt failed.
	const checkedAt = (at: number) =>
		new Date(at).toLocaleString(i18n.intlLocale, { dateStyle: 'short', timeStyle: 'short' });

	// What the Immich line says about a key lacking a scope Stella reads with (docs/dev/02 §2.24.1).
	const SCOPE_MESSAGE = {
		'user.read': 'immich.settings.scope.user.read',
		'person.read': 'immich.settings.scope.person.read',
		'person.statistics': 'immich.settings.scope.person.statistics',
		'asset.read': 'immich.settings.scope.asset.read',
		'asset.view': 'immich.settings.scope.asset.view'
	} as const;
	const OPTIONAL_SCOPE_MESSAGE = {
		'timeline.read': 'immich.settings.scope.timeline.read',
		'album.read': 'immich.settings.scope.album.read'
	} as const;

	// The picker holds an unsaved pick and follows what is stored whenever that changes (docs/dev/02 §2.1.3).
	let selfIds = $derived(data.user.selfContactId ? [data.user.selfContactId] : []);
</script>

<svelte:head><title>{t('common.pageTitle', { page: t('settings.title') })}</title></svelte:head>

<main class="mx-auto flex w-full max-w-reading flex-col gap-8 px-4 py-6 md:px-6 md:py-10">
	<header>
		<h1 class="text-2xl font-semibold text-fg">{t('settings.title')}</h1>
		<p class="text-fg-muted">{t('settings.intro')}</p>
	</header>

	<section class="flex flex-col gap-3">
		<h2 class="text-sm font-medium text-fg-muted">{t('settings.language.heading')}</h2>
		<div class="flex flex-col gap-3 rounded-app bg-card p-4 shadow-card">
			<div>
				<p class="font-medium text-fg">{t('settings.language.label')}</p>
				<p class="text-sm text-fg-muted">{t('settings.language.hint')}</p>
			</div>
			<LanguagePicker />
		</div>
	</section>

	<section class="flex flex-col gap-3">
		<h2 class="text-sm font-medium text-fg-muted">{t('settings.self.heading')}</h2>
		<div class="flex flex-col gap-3 rounded-app bg-card p-4 shadow-card">
			<div>
				{#if data.people.length > 0}
					<label for="self-contact" class="font-medium text-fg">{t('settings.self.label')}</label>
				{:else}
					<p class="font-medium text-fg">{t('settings.self.label')}</p>
				{/if}
				<p class="text-sm text-fg-muted">{t('settings.self.hint')}</p>
			</div>
			<!-- With nobody to pick from, the picker would be a dead end: offer to add yourself. -->
			{#if data.people.length === 0}
				<div class="flex flex-wrap items-center gap-3" data-testid="self-nobody-yet">
					<p class="min-w-0 flex-1 basis-56 text-sm text-fg-muted">
						{t('settings.self.nobodyYet')}
					</p>
					<Button variant="primary" icon="self" href={newPersonHref({ self: true })}>
						{t('settings.self.addYourself')}
					</Button>
				</div>
			{:else}
				<form method="POST" action="?/setSelf" class="flex flex-wrap items-center gap-2">
					<PersonSearchSelect
						people={data.people}
						name="contactId"
						bind:selectedIds={selfIds}
						id="self-contact"
						placeholder={t('settings.self.placeholder')}
						class="min-w-[14rem] flex-1"
					/>
					<Button type="submit">{t('common.save')}</Button>
				</form>
				{#if !data.user.selfContactId}
					<p class="text-sm text-fg-muted">
						{t('settings.self.notListed')}
						<a href={newPersonHref({ self: true })} class="font-medium text-link hover:underline">
							{t('settings.self.addYourself')}
						</a>
					</p>
				{/if}
			{/if}
			{#if data.user.selfContactId}
				<form method="POST" action="?/setSelf">
					<Button variant="ghost" size="sm">{t('settings.self.clear')}</Button>
				</form>
			{/if}
			<FormError message={form?.selfError} variant="inline" />
			{#if !form?.selfError && form?.selfSaved}
				<p class="text-sm text-fg-muted">{form.selfSaved}</p>
			{/if}
		</div>
	</section>

	<PrivacySettings blurPrivate={data.user.blurPrivate} />

	<!-- Every member's: who signs in is no secret; removing members and changing the vocabulary stay the admin's (§2.1). -->
	<section class="flex flex-col gap-3">
		<h2 class="text-sm font-medium text-fg-muted">{t('settings.household.heading')}</h2>
		<SettingsLink
			href="/settings/members"
			icon="people"
			title={t('settings.members.title')}
			blurb={t('settings.members.blurb')}
		/>
		{#if data.isAdmin}
			<SettingsLink
				href="/settings/relationship-types"
				icon="connectionPath"
				title={t('settings.data.relationshipTypes')}
				blurb={t('settings.data.relationshipTypesBlurb')}
			/>
		{/if}
	</section>

	<!-- Data checks are every member's, not under Data: the answers belong to the household, not the admin (docs/dev/02 §2.4.1, §2.2.3). -->
	<section class="flex flex-col gap-3">
		<h2 class="text-sm font-medium text-fg-muted">{t('settings.quality.heading')}</h2>
		<SettingsLink
			href="/settings/relationships"
			icon="search"
			title={t('settings.relationships.title')}
			blurb={t('settings.relationships.blurb')}
		/>
		<SettingsLink href="/settings/last-names" icon="rename" title={t('surnames.page.title')}>
			{#snippet blurb()}
				<span class="block text-sm text-fg-muted" data-testid="last-names-count">
					{data.lastNames.missing > 0 ? t('surnames.count', data.lastNames) : t('surnames.blurb')}
				</span>
			{/snippet}
		</SettingsLink>
		<SettingsLink
			href="/settings/first-name-only"
			icon="tidy"
			title={t('settings.firstNameOnly.title')}
			blurb={t('settings.firstNameOnly.blurb')}
			count={data.firstNameOnlyCount}
			countTestId="first-name-only-count"
		/>
		<SettingsLink
			href="/settings/same-address"
			icon="home"
			title={t('settings.sameAddress.title')}
			blurb={t('settings.sameAddress.blurb')}
		/>
		{#if data.nextcloudConflicts !== null}
			<SettingsLink
				href="/settings/nextcloud-conflicts"
				icon="sync"
				title={t('nextcloud.conflicts.title')}
				blurb={t('nextcloud.conflicts.blurb')}
				count={data.nextcloudConflicts}
				countTestId="nextcloud-conflicts-count"
			/>
		{/if}
	</section>

	<!-- Every member's: the feed shows what its member may see (docs/dev/02 §2.13.4). -->
	<section class="flex flex-col gap-3">
		<h2 class="text-sm font-medium text-fg-muted">{t('settings.calendar.heading')}</h2>
		<SettingsLink
			href="/settings/calendar"
			icon="calendar"
			title={t('settings.calendar.title')}
			blurb={t('settings.calendar.blurb')}
		/>
	</section>

	<!-- Every member's, not only the admin's: a token acts as whoever made it (docs/dev/02 §2.16.1). -->
	<section class="flex flex-col gap-3">
		<h2 class="text-sm font-medium text-fg-muted">{t('settings.api.heading')}</h2>
		<SettingsLink
			href="/settings/api-tokens"
			icon="apiToken"
			title={t('settings.api.title')}
			blurb={t('settings.api.blurb')}
		/>
	</section>

	<section class="flex flex-col gap-3">
		<h2 class="text-sm font-medium text-fg-muted">{t('settings.data.heading')}</h2>
		{#if data.isAdmin}
			<SettingsLink
				href="/settings/import"
				icon="import"
				title={t('settings.data.importPeople')}
				blurb={t('settings.data.importPeopleBlurb')}
			/>
			<form method="POST" action="/settings/export" class="contents">
				<button
					type="submit"
					class="flex w-full items-center gap-4 rounded-app bg-card p-4 text-left shadow-card transition-colors hover:bg-card-hover"
				>
					<span
						class="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary"
						aria-hidden="true"
					>
						<Icon name="export" size={18} />
					</span>
					<span class="min-w-0 flex-1">
						<span class="block font-medium text-fg">{t('settings.data.download')}</span>
						<span class="block text-sm text-fg-muted">{t('settings.data.downloadBlurb')}</span>
					</span>
					<span class="text-fg-subtle" aria-hidden="true"><Icon name="forward" size={16} /></span>
				</button>
			</form>
			<form method="POST" action="?/reconcileMedia" class="contents">
				<button
					type="submit"
					class="flex w-full items-center gap-4 rounded-app bg-card p-4 text-left shadow-card transition-colors hover:bg-card-hover"
				>
					<span
						class="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary"
						aria-hidden="true"
					>
						<Icon name="archive" size={18} />
					</span>
					<span class="min-w-0 flex-1">
						<span class="block font-medium text-fg">{t('settings.data.tidy')}</span>
						<span class="block text-sm text-fg-muted">{t('settings.data.tidyBlurb')}</span>
					</span>
				</button>
			</form>
			{#if form?.tidyResult}
				<p class="text-sm text-fg-muted" role="status">{form.tidyResult}</p>
				{#if form.tidyHeld}<p class="text-sm text-fg-muted">{form.tidyHeld}</p>{/if}
				{#if form.tidyMissing}<p class="text-sm break-all text-fg-muted">{form.tidyMissing}</p>{/if}
			{/if}
			<SettingsLink
				href="/settings/import/archive"
				icon="archive"
				title={t('settings.data.restore')}
				blurb={t('settings.data.restoreBlurb')}
			/>
		{:else}
			<p class="text-sm text-fg-subtle">{t('settings.data.adminOnly')}</p>
		{/if}
	</section>

	<!-- Every member sees the line; the admin also reads what the key means (docs/dev/02 §2.24.1). -->
	{#if data.immich}
		<section class="flex flex-col gap-3" data-testid="immich-settings">
			<h2 class="text-sm font-medium text-fg-muted">{t('immich.settings.heading')}</h2>
			<div class="flex items-start gap-4 rounded-app bg-card p-4 shadow-card">
				<span
					class="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary"
					aria-hidden="true"
				>
					<Icon name="photo" size={18} />
				</span>
				<div class="flex min-w-0 flex-1 flex-col gap-1">
					{#await data.immich}
						<p class="text-sm text-fg-subtle">{t('immich.settings.checking')}</p>
					{:then status}
						{#if status.state === 'connected'}
							<p class="font-medium text-fg" data-testid="immich-status">
								{t('immich.settings.connected', {
									owner: status.owner.name || status.owner.email,
									version: status.version
								})}
							</p>
							{#each status.lacking as scope (scope)}
								<p class="text-sm text-warning" data-testid="immich-lacking">
									{t(OPTIONAL_SCOPE_MESSAGE[scope])}
								</p>
							{/each}
							<p class="text-sm text-fg-muted">{t('immich.settings.howToLink')}</p>
						{:else}
							<p class="font-medium text-danger" role="status" data-testid="immich-status">
								{#if status.state === 'tooOld'}
									{t('immich.settings.tooOld', { version: status.version })}
								{:else if status.state === 'missingScope'}
									{t(SCOPE_MESSAGE[status.scope])}
								{:else if status.state === 'keyRejected'}
									{t('immich.settings.keyRejected')}
								{:else}
									{t('immich.settings.unreachable')}
								{/if}
							</p>
						{/if}
					{/await}
					{#if data.isAdmin}
						<p class="text-sm text-fg-muted">{t('immich.settings.sharing')}</p>
					{/if}
				</div>
			</div>
			<SettingsLink
				href="/settings/immich"
				icon="people"
				title={t('immich.match.title')}
				blurb={t('immich.match.blurb')}
			/>
		</section>
	{/if}

	<!-- Every member uses it, so every member sees how it is set up; the key only masked (§2.28.7). -->
	{#if data.assistant}
		<div class="flex flex-col gap-3">
			<AssistantSettings summary={data.assistant} />
			<SettingsLink
				href="/settings/description-form"
				icon="write"
				title={t('assistant.form.title')}
				blurb={t('assistant.form.link')}
			/>
		</div>
	{/if}

	<InstallCard />

	<section class="flex flex-col gap-3">
		<h2 class="text-sm font-medium text-fg-muted">{t('settings.account.heading')}</h2>
		<SignOutForm memberId={data.user.id} class="contents">
			<button
				type="submit"
				class="flex w-full items-center gap-4 rounded-app bg-card p-4 text-left shadow-card transition-colors hover:bg-card-hover"
			>
				<span
					class="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary"
					aria-hidden="true"
				>
					<Icon name="signOut" size={18} />
				</span>
				<span class="min-w-0 flex-1">
					<span class="block font-medium text-fg">{t('nav.signOut')}</span>
				</span>
			</button>
		</SignOutForm>
	</section>

	<section class="flex flex-col gap-3">
		<h2 class="text-sm font-medium text-fg-muted">{t('settings.about.heading')}</h2>
		<div class="flex flex-col gap-2 rounded-app bg-card p-4 shadow-card">
			<p class="font-medium text-fg">{t('settings.about.version', { version: data.version })}</p>
			{#if data.update}
				{#await data.update}
					<p class="text-sm text-fg-subtle">{t('settings.about.checking')}</p>
				{:then update}
					{#if update.state === 'available'}
						<p class="flex flex-wrap items-center gap-2 text-sm">
							<span
								class="rounded-control bg-primary-soft px-2 py-0.5 text-xs font-medium tracking-wide text-primary uppercase"
							>
								{t('settings.about.badge')}
							</span>
							<span class="text-fg">
								{t('settings.about.available', { version: update.latest })}
							</span>
							{#if update.releaseUrl}
								<a
									class="text-link hover:underline"
									href={update.releaseUrl}
									target="_blank"
									rel="noopener noreferrer"
								>
									{t('settings.about.releaseNotes')}
								</a>
							{/if}
						</p>
					{:else if update.state === 'unreachable'}
						<p class="text-sm text-fg-muted">{t('settings.about.unreachable')}</p>
					{:else}
						<p class="text-sm text-fg-muted">{t('settings.about.current')}</p>
					{/if}
					{#if update.stale && update.checkedAt !== null}
						<p class="text-sm text-fg-subtle">
							{t('settings.about.unreachableSince', { when: checkedAt(update.checkedAt) })}
						</p>
					{/if}
				{/await}
			{:else if data.isAdmin}
				<!-- Switching the check on is the operator's business, so only they are told about it. -->
				<p class="text-sm text-fg-subtle">{t('settings.about.off')}</p>
			{/if}
		</div>
		<SettingsLink
			href="/settings/whats-new"
			icon="whatsNew"
			title={t('whatsNew.title')}
			blurb={t('whatsNew.blurb')}
			preload={false}
		/>
	</section>
</main>

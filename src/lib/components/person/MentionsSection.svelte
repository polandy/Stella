<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import PrivateMark from '#lib/components/ui/PrivateMark.svelte';
	import Veil from '#lib/components/ui/Veil.svelte';
	import { placeholderFor } from '#lib/privacy/veil.js';
	import Sentence from '#lib/components/ui/Sentence.svelte';
	import Section from '#lib/components/ui/Section.svelte';
	import { cardShape } from '#lib/people/empty-cards.js';
	import { sectionAnchor } from '#lib/people/sections.js';
	import { dayLabel } from '#lib/dates/labels.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import type { PersonPageData } from './types';

	let { data }: { data: PersonPageData } = $props();

	const i18n = useI18n();
	const t = i18n.t;
</script>

<!-- Where somebody else names this person (docs/dev/02 §2.20.1): fills in after the page, read-only, already scoped to the viewer, each linking to where it is written; none leaves the card off (docs/dev/05 §5.5). -->
{#await data.mentionedIn then result}
	<!-- Marks the read as settled, so a test of the absent card does not pass before it came. -->
	<span hidden data-mentions-settled></span>
	{#if result.status === 'failed'}
		<Section id={sectionAnchor('mentions')} title={t('contact.section.mentions')}>
			<p role="alert" class="text-sm text-danger" data-testid="mentioned-in-failed">
				{t('contact.mentions.failed')}
			</p>
		</Section>
	{:else if cardShape('mentions', result.references.length > 0) !== 'absent'}
		{@const mentionedIn = result.references}
		<Section
			id={sectionAnchor('mentions')}
			title={t('contact.section.mentions')}
			count={mentionedIn.length}
		>
			<ul class="flex flex-col gap-2" data-testid="mentioned-in">
				{#each mentionedIn as reference (reference.kind + reference.entryId)}
					<li>
						<a
							href={reference.href}
							data-kind={reference.kind}
							class="block rounded-control bg-bg-sunken p-3 transition-colors hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
						>
							<div class="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
								<Icon name={reference.kind === 'note' ? 'write' : 'journal'} size={13} />
								<span class="text-fg-muted">
									<Sentence
										slots={['source']}
										say={(m) =>
											t(
												reference.kind === 'note'
													? 'contact.mentions.inNotes'
													: 'contact.mentions.inJournal',
												{ name: m.source }
											)}
									>
										{#snippet part()}<span class="font-medium text-fg">
												{reference.sourceName}
											</span>{/snippet}
									</Sentence>
									{#if reference.author?.self}· {t(
											'contact.mentions.byYou'
										)}{:else if reference.author}· {t('contact.mentions.by', {
											author: reference.author.name
										})}{/if}
								</span>
								{#if reference.visibility === 'private'}
									<PrivateMark class="ml-auto text-xs" />
								{/if}
								<span
									class="text-xs text-fg-subtle"
									class:ml-auto={reference.visibility !== 'private'}
								>
									{dayLabel(i18n, reference.day)}
								</span>
							</div>
							<!-- A private entry's words stay blurred here too (docs/dev/02 §2.10.1); the link opens it. -->
							<Veil
								id="mention:{reference.kind}:{reference.entryId}"
								isPrivate={reference.visibility === 'private'}
								label={t('privacy.veil.text')}
								passive
							>
								{#snippet standIn()}
									{#if reference.title}
										<p class="text-sm font-medium text-fg">{placeholderFor(reference.title)}</p>
									{/if}
									<p class="text-sm text-fg-muted">{placeholderFor(reference.snippet)}</p>
								{/snippet}
								{#if reference.title}
									<p class="text-sm font-medium text-fg">{reference.title}</p>
								{/if}
								{#if reference.snippet}
									<p class="text-sm text-fg-muted">{reference.snippet}</p>
								{/if}
							</Veil>
						</a>
					</li>
				{/each}
			</ul>
		</Section>
	{/if}
{/await}

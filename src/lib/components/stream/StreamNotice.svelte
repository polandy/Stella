<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import StreamWhen from '#lib/components/stream/StreamWhen.svelte';
	import type { StreamTime } from '#lib/stream/days.js';
	import Sentence from '#lib/components/ui/Sentence.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { MessageKey } from '#lib/i18n/translate.js';
	import type { NoticeContent, RemovedRecordKind } from '#lib/stream/notices.js';

	// An activity-log line (docs/dev/02 §2.11): a removal as written, facts said in the reader's language; a visible person is a link.
	let {
		content,
		who,
		self,
		time,
		readerId,
		canOpen
	}: {
		content: NoticeContent;
		who: string;
		/** Whether the actor is the reader: the sentence says *you* in the second person. */
		self: boolean;
		/** When it happened, as the stream says it. */
		time: StreamTime;
		/** Who reads the stream: a removed note of theirs is "your note". */
		readerId: string;
		/** Whether the reader may open this person — someone they can see. */
		canOpen: (contactId: string) => boolean;
	} = $props();

	const t = useTranslate();
	const icon = $derived(
		content.kind === 'text' ||
			content.kind === 'removed' ||
			content.kind === 'memberRemoved' ||
			content.kind === 'circleDeleted'
			? 'remove'
			: content.kind === 'memberRestored'
				? 'addPerson'
				: 'rename'
	);

	/** Removing a record, by kind: "You removed your note on Nina", "Max removed Nina’s photo of Lea". */
	const REMOVED_KEY = {
		note: 'home.stream.removedNote',
		journal_entry: 'home.stream.removedEntry',
		interaction: 'home.stream.removedTouchpoint',
		photo: 'home.stream.removedPhoto',
		circle_photo: 'home.stream.removedPhoto'
	} as const satisfies Record<RemovedRecordKind, MessageKey>;

	type Marks = Record<'actor' | 'person', string>;

	/** The line as one whole message, and the person it is about: a link when the reader may open them. */
	const line = $derived.by(
		(): { say: (m: Marks) => string; person: string; href: string | null } => {
			const link = (id: string | null) => (id && canOpen(id) ? `/contacts/${id}` : null);
			switch (content.kind) {
				case 'text':
					return { say: (m) => `${m.actor} ${content.text}`, person: '', href: null };
				case 'lastNames':
					return {
						say: (m) =>
							t('home.stream.lastNames', {
								actor: m.actor,
								self,
								name: content.lastName,
								count: content.count
							}),
						person: '',
						href: null
					};
				case 'memberRemoved':
					return {
						say: (m) =>
							t('home.stream.memberRemoved', { actor: m.actor, self, name: content.name }),
						person: '',
						href: null
					};
				case 'memberRestored':
					return {
						say: (m) =>
							t('home.stream.memberRestored', { actor: m.actor, self, name: content.name }),
						person: '',
						href: null
					};
				case 'circleDeleted':
					return {
						say: (m) => t('home.stream.circleDeleted', { actor: m.actor, self, name: m.person }),
						person: content.name,
						href: null
					};
				case 'removed':
					return {
						say: (m) =>
							t(REMOVED_KEY[content.recordKind], {
								actor: m.actor,
								self,
								yours: content.authorId === readerId,
								author: content.authorName,
								person: m.person
							}),
						person: content.person,
						href: link(content.contactId)
					};
				case 'rename':
					return {
						say: (m) =>
							content.from === content.to
								? t('home.stream.nameEdited', { actor: m.actor, self, person: m.person })
								: t('home.stream.renamed', {
										actor: m.actor,
										self,
										from: content.from,
										to: m.person
									}),
						person: content.to,
						href: link(content.contactId)
					};
			}
		}
	);
</script>

<span
	class="grid size-8 shrink-0 place-items-center rounded-full bg-bg-sunken text-fg-subtle"
	aria-hidden="true"
>
	<Icon name={icon} size={14} />
</span>
<div class="min-w-0">
	<div
		class="flex flex-wrap items-baseline gap-x-1.5 text-[13px] text-fg-muted"
		data-testid="stream-notice"
	>
		<span>
			<Sentence slots={['actor', 'person']} say={line.say}>
				{#snippet part(slot)}
					{#if slot === 'actor'}<b class="font-semibold text-fg">{who}</b>{:else if line.href}<a
							href={line.href}
							class="font-medium text-fg hover:underline"
						>
							{line.person}
						</a>{:else}<span class="font-medium text-fg">{line.person}</span>{/if}
				{/snippet}
			</Sentence>
		</span>
		<StreamWhen {time} />
	</div>
</div>

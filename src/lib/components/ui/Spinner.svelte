<script lang="ts">
	// The one spinner (docs/dev/05 §5.7): decoration beside words that say what runs, so hidden from assistive tech; still where motion is not wanted.
	let { class: className = '' }: { class?: string } = $props();
</script>

<span
	aria-hidden="true"
	class="size-4 shrink-0 animate-spin rounded-full border-2 border-primary-soft border-t-primary motion-reduce:animate-none {className}"
></span>

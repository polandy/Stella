<script lang="ts">
	// A picture picked on the device; its address lives as long as it is on screen, so a form put away and brought back shows it again.
	let { file, class: className }: { file: File; class: string } = $props();

	let url = $state<string>();
	$effect(() => {
		const made = URL.createObjectURL(file);
		url = made;
		return () => URL.revokeObjectURL(made);
	});
</script>

<img src={url} alt="" class={className} />

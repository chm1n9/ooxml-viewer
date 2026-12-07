<script lang="ts">
  import type { ComparisonView } from './packageComparison';
  export let mode: ComparisonView;
  export let onChange: (view: ComparisonView) => void;
</script>

<div class="comparison-view-toggle" role="group" aria-label="Comparison view">
  <button class="toolbar-utility" type="button" aria-pressed={mode === 'split'} on:click={() => onChange('split')}>Side by side</button>
  <button class="toolbar-utility" type="button" aria-pressed={mode === 'inline'} on:click={() => onChange('inline')}>Inline</button>
</div>

<style>
  .comparison-view-toggle { display: flex; gap: 3px; flex-shrink: 0; }
  button { font-size: 11px; padding: 5px 7px; white-space: nowrap; }
  button[aria-pressed='true'] { background: var(--color-primary-light); color: var(--color-primary); }
</style>

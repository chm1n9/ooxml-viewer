<script lang="ts">
  import { onMount } from 'svelte';
  import type JSZip from 'jszip';
  import ComparisonPart from './ComparisonPart.svelte';
  import ComparisonViewToggle from './ComparisonViewToggle.svelte';
  import { createEditorSearchSession } from './editorSearch';
  import { loadComparisonView, saveComparisonView, type ComparisonView } from './packageComparison';
  import type { SourcePreviewChange } from './sourceChanges';

  export let before: JSZip;
  export let after: JSZip;
  export let change: SourcePreviewChange;
  export let active = true;
  export let onClose: () => void;
  export let sessions = { left: createEditorSearchSession(), right: createEditorSearchSession() };
  let mode: ComparisonView = 'inline';
  let closeButton: HTMLButtonElement;
  let panel: HTMLElement;
  let comparison: ComparisonPart | null = null;
  $: left = { name: 'Loaded source', zip: before };
  $: right = { name: 'Disk source', zip: after };

  export function captureView() { return comparison?.captureView() ?? null; }
  export function prepareToHide() { comparison?.prepareToHide(); }
  export function focusComparison() { comparison?.focusComparison(); }
  function setMode(next: ComparisonView) { mode = next; saveComparisonView(next); }
  function onKeydown(event: KeyboardEvent) {
    if (!active || event.defaultPrevented || event.isComposing) return;
    if (!(event.target instanceof Node) || !panel?.contains(event.target)) return;
    if (event.key === 'Escape' && !comparison?.hasOpenSearch()) {
      event.preventDefault(); event.stopPropagation(); onClose();
    }
  }
  onMount(() => {
    mode = loadComparisonView(window.innerWidth);
    closeButton.focus({ preventScroll: true });
  });
</script>

<svelte:window on:keydown={onKeydown} />
<section bind:this={panel} class="source-diff-panel" aria-label="Source diff" tabindex="-1">
  <header>
    <span class="source-diff-path" title={change.path}>{change.path}</span>
    <span class="source-diff-badge" title="Last loaded source → Updated source. Local edits are excluded.">Loaded → Disk · Read-only</span>
    <button bind:this={closeButton} type="button" class="toolbar-utility source-diff-back" title="Back to editor" aria-label="Back to editor" on:click={onClose}>
      <span class="i-tabler-arrow-left w-3.5 h-3.5" aria-hidden="true"></span>Back to editor
    </button>
  </header>
  <ComparisonPart bind:this={comparison} {left} {right} {change} {mode} {sessions} showPath={false} context="source" activeView={active}>
    <div slot="controls"><ComparisonViewToggle {mode} onChange={setMode} /></div>
  </ComparisonPart>
</section>

<style>
  .source-diff-panel { display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; outline: none; background: var(--color-bg-white); color: var(--color-text-primary); border: 1px solid var(--color-border-base); border-left: 0; border-radius: 8px 0 0 8px; }
  header { display: flex; flex-shrink: 0; align-items: center; gap: 8px; min-height: 40px; box-sizing: border-box; padding: 0 12px; border-bottom: 1px solid var(--color-border-base); background: var(--color-bg-secondary); }
  .source-diff-path { flex: 1; min-width: 0; font: 12px ui-monospace, monospace; color: var(--color-text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .source-diff-badge { flex-shrink: 0; font-size: 11px; line-height: 20px; padding: 0 6px; border-radius: 4px; color: var(--color-primary); background: var(--color-primary-light); white-space: nowrap; }
  .source-diff-back { display: inline-flex; align-items: center; justify-content: center; gap: 4px; flex-shrink: 0; height: 28px; padding: 0 6px; font-size: 11px; white-space: nowrap; }
</style>

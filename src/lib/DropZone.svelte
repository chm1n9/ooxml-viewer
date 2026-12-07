<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import { ACCEPT_OFFICE_EXTENSIONS } from './constants';

  const dispatch = createEventDispatcher<{ click: void; compare: void; cancelCompare: void }>();
  export let dragging = false;
  export let busy = false;
  export let pendingFileName = '';
</script>

<div class="drop-zone hero-transition" class:dragging role="group" aria-label="Open or compare Office files">
  <button class="drop-zone-open" type="button" disabled={busy} on:click={() => dispatch('click')}>
    <span class="i-tabler-upload w-6 h-6 text-text-secondary mb-1" aria-hidden="true"></span>
    <span class="text-sm text-text-primary">Drop Office files anywhere</span>
    <span class="text-sm text-text-secondary">one to explore · two to compare</span>
    <span class="mt-2 text-xs font-mono text-text-secondary" title={ACCEPT_OFFICE_EXTENSIONS.join(' · ')}>.pptx · .docx · .xlsx · .thmx</span>
    <span class="text-xs text-text-secondary">Also supports templates, slide shows &amp; macro-enabled files</span>
  </button>
  <div class="drop-zone-footer" class:has-selection={!!pendingFileName}>
    {#if pendingFileName}
      <span class="pending-file" title={pendingFileName}>Left · {pendingFileName}</span>
    {/if}
    <button class="toolbar-utility compare-entry" type="button" disabled={busy} on:click={() => dispatch('compare')}>
      <span class="i-tabler-arrows-diff w-4 h-4" aria-hidden="true"></span>
      {pendingFileName ? 'Choose second file' : 'Compare two files'}
    </button>
    {#if pendingFileName}
      <button class="toolbar-utility cancel-compare" type="button" disabled={busy} title="Cancel comparison" aria-label="Cancel comparison" on:click={() => dispatch('cancelCompare')}>
        <span class="i-tabler-x w-3.5 h-3.5" aria-hidden="true"></span>
      </button>
    {/if}
  </div>
</div>

<style>
  .drop-zone { overflow: hidden; border: 1px dashed var(--color-border-base); border-radius: 8px; background: var(--color-bg-secondary); transition: border-color 150ms, background-color 150ms; }
  .drop-zone:hover, .drop-zone:focus-within, .drop-zone.dragging { border-color: var(--color-primary); }
  .drop-zone.dragging { background: var(--color-primary-light); }
  .drop-zone-open { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: 180px; box-sizing: border-box; padding: 24px; border: 0; background: transparent; font: inherit; cursor: pointer; }
  .drop-zone-open:hover { background: var(--color-primary-light); }
  .drop-zone-open:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -3px; }
  .drop-zone-footer { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 42px; padding: 4px 12px; box-sizing: border-box; border-top: 1px solid var(--color-border-base); }
  .drop-zone-footer.has-selection { justify-content: flex-start; }
  .compare-entry { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 5px 8px; font-size: 12px; white-space: nowrap; }
  .pending-file { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; font-size: 11px; color: var(--color-text-secondary); }
  .cancel-compare { display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; padding: 0; flex-shrink: 0; }
</style>

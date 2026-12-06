<script lang="ts">
  import { onMount } from 'svelte';
  import {
    getThemePreference,
    onThemePreferenceChange,
    setThemePreference,
    type ThemePreference,
  } from './theme';

  const options: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];

  let preference = $state<ThemePreference>(getThemePreference());

  onMount(() => onThemePreferenceChange((next) => (preference = next)));

  function select(value: ThemePreference) {
    preference = value;
    setThemePreference(value);
  }
</script>

<div class="toggle" role="radiogroup" aria-label="Color theme">
  {#each options as option (option.value)}
    <button
      type="button"
      role="radio"
      aria-checked={preference === option.value}
      class:active={preference === option.value}
      onclick={() => select(option.value)}
    >
      {option.label}
    </button>
  {/each}
</div>

<style>
  .toggle {
    display: inline-flex;
    border: 1px solid var(--border-strong);
    border-radius: 6px;
    overflow: hidden;
  }

  button {
    appearance: none;
    border: none;
    background: transparent;
    color: var(--fg-muted);
    font: inherit;
    font-size: 11px;
    padding: 3px 8px;
    cursor: pointer;
  }

  button + button {
    border-left: 1px solid var(--border-strong);
  }

  button:hover {
    background: var(--bg-hover);
    color: var(--fg);
  }

  button.active {
    background: var(--accent);
    color: var(--accent-fg);
  }
</style>

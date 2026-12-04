import { mount, type Component } from 'svelte';
import { reportError, reportMounted } from './diagnostics';
import Root from './Root.svelte';

export function mountApp(app: Component): void {
  try {
    const target = document.getElementById('app');
    if (!target) throw new Error('Missing #app mount element');
    mount(Root, { target, props: { app } });
    reportMounted();
  } catch (err) {
    reportError('mount failed', err);
  }
}

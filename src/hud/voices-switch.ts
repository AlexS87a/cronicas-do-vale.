import type { VoicesSetting } from '../hideout/voices-setting.ts';
import { el, label } from './dom.ts';

export const VOICES_SWITCH = {
  text: 'Players’ voices',
} as const;

export function mountVoicesSwitch(parent: HTMLElement, setting: VoicesSetting): void {
  const row: HTMLDivElement = el('div', 'volume-head', parent);
  label('volume-mute-label', VOICES_SWITCH.text, row);
  const toggle: HTMLButtonElement = el('button', 'set-switch', row);
  toggle.type = 'button';
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-label', VOICES_SWITCH.text);
  el('span', 'set-switch-knob', toggle);
  const render = (): void => {
    toggle.setAttribute('aria-checked', String(setting.on()));
  };
  toggle.addEventListener('click', (): void => {
    setting.set(!setting.on());
    render();
  });
  render();
}

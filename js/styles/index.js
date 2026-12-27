/*
 * Picker style registry.
 *
 * To add a style: write a module in this folder that exports a create
 * function (see wheel.js for the interface), import it here and add it to
 * STYLES. Entries with `create: null` show in the menu as "coming soon".
 */
import { createWheel } from './wheel.js';
import { createRoller } from './roller.js';
import { createCards } from './cards.js';
import { createDip } from './dip.js';

// `verb` is the word on the picker's Spin button.
export const STYLES = [
  { id: 'wheel', label: 'Wheel', verb: 'Spin', create: createWheel },
  { id: 'roller', label: 'Roller', verb: 'Roll', create: createRoller },
  { id: 'cards', label: 'Cards', verb: 'Pick', create: createCards },
  { id: 'dip', label: 'Lucky dip', verb: 'Draw', create: createDip }
];

/** Returns the style with this id, or the wheel if it doesn't exist. */
export function getStyle(id) {
  return STYLES.find((s) => s.id === id && s.create) || STYLES[0];
}

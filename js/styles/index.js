/*
 * Picker style registry.
 *
 * To add a style: write a module in this folder that exports a create
 * function (see wheel.js for the interface), import it here and add it to
 * STYLES. Entries with `create: null` show in the menu as "coming soon".
 */
import { createWheel } from './wheel.js';

export const STYLES = [
  { id: 'wheel', label: 'Wheel', create: createWheel },
  { id: 'roller', label: 'Roller (coming soon)', create: null },
  { id: 'cards', label: 'Cards (coming soon)', create: null },
  { id: 'dip', label: 'Lucky dip (coming soon)', create: null }
];

/** Returns the style with this id, or the wheel if it doesn't exist yet. */
export function getStyle(id) {
  return STYLES.find((s) => s.id === id && s.create) || STYLES[0];
}

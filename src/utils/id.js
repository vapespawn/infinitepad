let _counter = 0;

/**
 * Generate a lightweight unique ID.
 * Uses a timestamp + counter suffix to avoid collisions even when called rapidly.
 */
export function generateId() {
  _counter = (_counter + 1) % 100000;
  return `${Date.now()}-${_counter}`;
}

let nextId = 0;

export function fieldId(prefix: string): string {
  nextId += 1;
  return `pv-${prefix}-${String(nextId)}`;
}

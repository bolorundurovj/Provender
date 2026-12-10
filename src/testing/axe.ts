import axe from 'axe-core';

const IMPACTS_THAT_FAIL = new Set(['serious', 'critical']);

export async function expectNoSeriousA11yViolations(element: Element): Promise<void> {
  const results = await axe.run(element, {
    rules: { 'color-contrast': { enabled: false } },
  });
  const failing = results.violations.filter((violation) =>
    IMPACTS_THAT_FAIL.has(violation.impact ?? ''),
  );
  if (failing.length > 0) {
    const summary = failing
      .map(
        (violation) =>
          `${violation.id}: ${violation.help} (${String(violation.nodes.length)} nodes)`,
      )
      .join('\n');
    throw new Error(`Accessibility violations:\n${summary}`);
  }
}

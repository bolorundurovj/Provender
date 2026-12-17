import { describe, expect, it } from 'vitest';
import {
  attributedBlock,
  buildPreparationHtml,
  parseServingsFromYield,
  instructionBlocks,
} from './recipe-rich-text';
import type { ParsedRecipe } from './schema-org';

const base: ParsedRecipe = {
  name: 'Toast',
  description: null,
  yieldText: null,
  ingredients: [],
  instructions: [],
  prepTime: null,
  cookTime: null,
  totalTime: null,
  author: null,
  images: [],
};

describe('recipe rich text edge cases', () => {
  it('formats iso durations', () => {
    expect(attributedBlock({ ...base, totalTime: 'PT1H30M' }, null)).toBe('Total 1h 30m');
    expect(attributedBlock({ ...base, prepTime: 'P1DT2H' }, null)).toBe('Prep 1d 2h');
    expect(attributedBlock({ ...base, cookTime: 'PT45M' }, null)).toBe('Cook 45m');
    expect(attributedBlock({ ...base, totalTime: 'P' }, null)).toBe('Total P');
    expect(attributedBlock({ ...base, totalTime: 'nonsense' }, null)).toBe('Total nonsense');
    expect(attributedBlock(base, null)).toBeNull();
  });

  it('builds empty preparation when there is nothing to say', () => {
    expect(buildPreparationHtml(base, null)).toBe('');
  });

  it('keeps plain steps as ordered items', () => {
    const html = buildPreparationHtml(
      { ...base, instructions: [{ kind: 'step', text: 'Mix.' }] },
      null,
    );
    expect(html).toContain('<ol><li>Mix.</li></ol>');
  });

  it('counts only whole positive servings', () => {
    expect(parseServingsFromYield('0')).toBeNull();
    expect(parseServingsFromYield('-2')).toBeNull();
    expect(parseServingsFromYield('2.5')).toBeNull();
  });

  it('emits section headings and numbered steps in order', () => {
    expect(
      instructionBlocks([
        { kind: 'step', text: 'Mix.' },
        {
          kind: 'section',
          name: 'Bake',
          steps: [{ kind: 'step', text: 'Oven.' }],
        },
      ]),
    ).toEqual([
      { kind: 'numbered', text: '1. Mix.' },
      { kind: 'heading', text: 'Bake' },
      { kind: 'numbered', text: '2. Oven.' },
    ]);
  });
});

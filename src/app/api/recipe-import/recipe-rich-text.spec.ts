import { describe, expect, it } from 'vitest';
import type { ParsedRecipe } from './schema-org';
import {
  attributedBlock,
  buildPreparationHtml,
  instructionBlocks,
  parseServingsFromYield,
} from './recipe-rich-text';

const recipe: ParsedRecipe = {
  name: 'Baked eggs',
  description: 'A quick dinner <with> & "markup".',
  yieldText: '2',
  ingredients: ['eggs'],
  instructions: [
    { kind: 'step', text: 'Heat the pan.' },
    {
      kind: 'section',
      name: 'Sauce',
      steps: [{ kind: 'step', text: 'Melt butter.' }],
    },
  ],
  prepTime: 'PT10M',
  cookTime: 'PT20M',
  totalTime: 'PT30M',
  author: 'Ada',
  images: ['https://example.org/eggs.jpg'],
};

describe('recipe rich text', () => {
  it('escapes html and keeps attribution and order', () => {
    const html = buildPreparationHtml(recipe, 'https://blog.example/eggs');
    expect(html).toContain('A quick dinner &lt;with&gt; &amp; &quot;markup&quot;.');
    expect(html).toContain('Prep 10m · Cook 20m · Total 30m');
    expect(html).toContain('Author: Ada');
    expect(html).toContain('Source: https://blog.example/eggs');
    expect(html).toContain('<h3>Sauce</h3>');
    expect(html.indexOf('Heat the pan.')).toBeLessThan(html.indexOf('Melt butter.'));
  });

  it('builds numbered blocks without losing sections', () => {
    expect(instructionBlocks(recipe.instructions)).toEqual([
      { kind: 'numbered', text: '1. Heat the pan.' },
      { kind: 'heading', text: 'Sauce' },
      { kind: 'numbered', text: '2. Melt butter.' },
    ]);
  });

  it('groups consecutive steps into one ordered list', () => {
    const html = buildPreparationHtml(
      {
        ...recipe,
        description: null,
        instructions: [
          { kind: 'step', text: 'First.' },
          { kind: 'step', text: 'Second.' },
          { kind: 'step', text: 'Third.' },
        ],
      },
      null,
    );
    expect(html.match(/<ol>/g)).toHaveLength(1);
    expect(html.match(/<li>/g)).toHaveLength(3);
    expect(html).toContain('<ol><li>First.</li><li>Second.</li><li>Third.</li></ol>');
  });

  it('keeps the source when the author is missing', () => {
    const block = attributedBlock({ ...recipe, author: null }, 'https://blog.example/eggs');
    expect(block).toContain('Source: https://blog.example/eggs');
    expect(block).not.toContain('Author:');
    expect(
      attributedBlock(
        { ...recipe, author: null, prepTime: null, cookTime: null, totalTime: null },
        null,
      ),
    ).toBeNull();
  });

  it('parses whole positive servings only', () => {
    expect(parseServingsFromYield('2')).toBe(2);
    expect(parseServingsFromYield('12 biscuits')).toBeNull();
    expect(parseServingsFromYield('4-6')).toBeNull();
    expect(parseServingsFromYield(null)).toBeNull();
  });
});

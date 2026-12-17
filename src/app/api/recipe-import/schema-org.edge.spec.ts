import { describe, expect, it } from 'vitest';
import { extractSchemaOrgRecipes } from './schema-org';

describe('extractSchemaOrgRecipes edge cases', () => {
  it('reads recipes from nested graphs inside arrays', () => {
    const html = `<script type="application/ld+json">${JSON.stringify([
      {
        '@graph': [
          {
            '@type': 'Recipe',
            name: 'Soup',
            recipeIngredient: ['water'],
            recipeInstructions: ['Boil.'],
          },
        ],
      },
    ])}</script>`;
    expect(extractSchemaOrgRecipes(html).map((row) => row.name)).toEqual(['Soup']);
  });

  it('accepts schema.org url types and numeric yields', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      '@type': 'https://schema.org/Recipe',
      name: 'Stew',
      recipeYield: 4,
      recipeIngredient: ['beef'],
      recipeInstructions: { '@type': 'HowToStep', text: 'Simmer.' },
    })}</script>`;
    const recipes = extractSchemaOrgRecipes(html);
    expect(recipes[0]?.yieldText).toBe('4');
    expect(recipes[0]?.instructions).toEqual([{ kind: 'step', text: 'Simmer.' }]);
  });

  it('ignores empty script blocks and non-string instructions', () => {
    const html = `<script type="application/ld+json"></script>
      <script type="application/ld+json">${JSON.stringify({
        '@type': 'Recipe',
        name: 'Odd',
        recipeIngredient: 5,
        recipeInstructions: [null, 3, { '@type': 'HowToSection', name: 'Part' }],
      })}</script>`;
    const recipes = extractSchemaOrgRecipes(html);
    expect(recipes).toHaveLength(1);
    expect(recipes[0]?.ingredients).toEqual(['5']);
    expect(recipes[0]?.instructions).toEqual([{ kind: 'section', name: 'Part', steps: [] }]);
  });

  it('uses name or description when a step has no text', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      '@type': 'Recipe',
      name: 'Named steps',
      recipeInstructions: [{ '@type': 'HowToStep', name: 'Chop' }, { description: 'Mix well.' }],
    })}</script>`;
    expect(extractSchemaOrgRecipes(html)[0]?.instructions).toEqual([
      { kind: 'step', text: 'Chop' },
      { kind: 'step', text: 'Mix well.' },
    ]);
  });

  it('reads author arrays and image strings', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      '@type': 'Recipe',
      name: 'Cake',
      author: [{ name: 'First' }, { name: 'Second' }],
      image: 'https://example.org/cake.jpg',
    })}</script>`;
    const recipe = extractSchemaOrgRecipes(html)[0];
    expect(recipe?.author).toBe('First');
    expect(recipe?.images).toEqual(['https://example.org/cake.jpg']);
  });
});

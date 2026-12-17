import { describe, expect, it } from 'vitest';
import { extractSchemaOrgRecipes } from './schema-org';

describe('extractSchemaOrgRecipes remaining branches', () => {
  it('skips images without a url', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      '@type': 'Recipe',
      name: 'No image',
      image: [{ '@type': 'ImageObject' }, 7],
    })}</script>`;
    expect(extractSchemaOrgRecipes(html)[0]?.images).toEqual([]);
  });

  it('returns null author when none is readable', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      '@type': 'Recipe',
      name: 'No author',
      author: [{}, 3],
    })}</script>`;
    expect(extractSchemaOrgRecipes(html)[0]?.author).toBeNull();
  });

  it('parses yield arrays and empty yields', () => {
    const html = `<script type="application/ld+json">${JSON.stringify([
      { '@type': 'Recipe', name: 'A', recipeYield: ['6', 'servings'] },
      { '@type': 'Recipe', name: 'B', recipeYield: [] },
    ])}</script>`;
    const recipes = extractSchemaOrgRecipes(html);
    expect(recipes[0]?.yieldText).toBe('6');
    expect(recipes[1]?.yieldText).toBeNull();
  });

  it('reads image contentUrl and description-only steps', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      '@type': 'Recipe',
      name: 'C',
      image: { '@type': 'ImageObject', contentUrl: 'https://example.org/c.jpg' },
      recipeInstructions: [{ description: 'Stir.' }],
    })}</script>`;
    const recipe = extractSchemaOrgRecipes(html)[0];
    expect(recipe?.images).toEqual(['https://example.org/c.jpg']);
    expect(recipe?.instructions).toEqual([{ kind: 'step', text: 'Stir.' }]);
  });
});

import { describe, expect, it } from 'vitest';
import { extractSchemaOrgRecipes } from './schema-org';

function page(scripts: readonly string[]): string {
  const blocks = scripts
    .map((script) => `<script type="application/ld+json">${script}</script>`)
    .join('\n');
  return `<!doctype html><html><head>${blocks}</head><body></body></html>`;
}

describe('extractSchemaOrgRecipes', () => {
  it('reads a single Recipe object', () => {
    const recipes = extractSchemaOrgRecipes(
      page([
        JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'Recipe',
          name: 'Baked eggs with spinach and tomato',
          description: 'A quick skillet dinner.',
          recipeYield: '2',
          recipeIngredient: ['100 g baby spinach', '7 garlic cloves, crushed'],
          recipeInstructions: ['Heat the pan.', 'Bake the eggs.'],
          author: 'Salt and Stock',
          prepTime: 'PT10M',
          cookTime: 'PT20M',
          image: 'https://example.org/eggs.jpg',
        }),
      ]),
    );
    expect(recipes).toHaveLength(1);
    expect(recipes[0]).toMatchObject({
      name: 'Baked eggs with spinach and tomato',
      description: 'A quick skillet dinner.',
      yieldText: '2',
      ingredients: ['100 g baby spinach', '7 garlic cloves, crushed'],
      author: 'Salt and Stock',
      prepTime: 'PT10M',
      cookTime: 'PT20M',
      images: ['https://example.org/eggs.jpg'],
    });
    expect(recipes[0]?.instructions).toEqual([
      { kind: 'step', text: 'Heat the pan.' },
      { kind: 'step', text: 'Bake the eggs.' },
    ]);
  });

  it('handles arrays, @graph and multiple candidates', () => {
    const recipes = extractSchemaOrgRecipes(
      page([
        JSON.stringify([
          { '@type': 'WebSite', name: 'Blog' },
          {
            '@graph': [
              {
                '@type': 'https://schema.org/Recipe',
                name: 'Pancakes',
                recipeIngredient: ['1 cup flour'],
                recipeInstructions: ['Mix and fry.'],
              },
              {
                '@type': ['Recipe'],
                name: 'Waffles',
                recipeIngredient: ['2 eggs'],
                recipeInstructions: ['Mix and bake.'],
              },
            ],
          },
        ]),
      ]),
    );
    expect(recipes.map((recipe) => recipe.name)).toEqual(['Pancakes', 'Waffles']);
  });

  it('keeps HowToStep order and HowToSection headings', () => {
    const recipes = extractSchemaOrgRecipes(
      page([
        JSON.stringify({
          '@type': 'Recipe',
          name: 'Layered dish',
          recipeInstructions: [
            { '@type': 'HowToStep', text: 'Boil water.' },
            {
              '@type': 'HowToSection',
              name: 'Sauce',
              itemListElement: [
                { '@type': 'HowToStep', text: 'Melt butter.' },
                { '@type': 'HowToStep', text: 'Add flour.' },
              ],
            },
            'Serve hot.',
          ],
        }),
      ]),
    );
    expect(recipes[0]?.instructions).toEqual([
      { kind: 'step', text: 'Boil water.' },
      {
        kind: 'section',
        name: 'Sauce',
        steps: [
          { kind: 'step', text: 'Melt butter.' },
          { kind: 'step', text: 'Add flour.' },
        ],
      },
      { kind: 'step', text: 'Serve hot.' },
    ]);
  });

  it('ignores malformed blocks and non-recipe objects', () => {
    const recipes = extractSchemaOrgRecipes(
      page(['{ not json', JSON.stringify({ '@type': 'Person', name: 'Chef' }), '']),
    );
    expect(recipes).toEqual([]);
  });

  it('skips recipes without a name and dedupes identical recipes', () => {
    const recipe = {
      '@type': 'Recipe',
      name: 'Toast',
      recipeIngredient: ['1 slice bread'],
      recipeInstructions: ['Toast it.'],
    };
    const recipes = extractSchemaOrgRecipes(page([JSON.stringify([recipe, recipe])]));
    expect(recipes).toHaveLength(1);
    const nameless = extractSchemaOrgRecipes(page([JSON.stringify({ '@type': 'Recipe' })]));
    expect(nameless).toEqual([]);
  });

  it('parses image objects and author objects', () => {
    const recipes = extractSchemaOrgRecipes(
      page([
        JSON.stringify({
          '@type': 'Recipe',
          name: 'Soup',
          image: [
            { '@type': 'ImageObject', url: 'https://example.org/soup.jpg' },
            'https://example.org/soup2.jpg',
          ],
          author: { '@type': 'Person', name: 'Ada' },
          recipeYield: 4,
        }),
      ]),
    );
    expect(recipes[0]?.images).toEqual([
      'https://example.org/soup.jpg',
      'https://example.org/soup2.jpg',
    ]);
    expect(recipes[0]?.author).toBe('Ada');
    expect(recipes[0]?.yieldText).toBe('4');
  });
});

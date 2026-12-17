export interface RecipeInstructionStep {
  readonly kind: 'step';
  readonly text: string;
}

export interface RecipeInstructionSection {
  readonly kind: 'section';
  readonly name: string | null;
  readonly steps: readonly RecipeInstructionStep[];
}

export type RecipeInstructionItem = RecipeInstructionStep | RecipeInstructionSection;

export interface ParsedRecipe {
  readonly name: string;
  readonly description: string | null;
  readonly yieldText: string | null;
  readonly ingredients: readonly string[];
  readonly instructions: readonly RecipeInstructionItem[];
  readonly prepTime: string | null;
  readonly cookTime: string | null;
  readonly totalTime: string | null;
  readonly author: string | null;
  readonly images: readonly string[];
}

const SCRIPT_PATTERN =
  /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

function asArray(value: unknown): unknown[] {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function asText(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function typeNames(value: unknown): string[] {
  return asArray(value)
    .map((entry) => (typeof entry === 'string' ? entry : null))
    .filter((entry): entry is string => entry !== null)
    .map((entry) => entry.replace(/^https?:\/\/schema\.org\//i, '').toLowerCase());
}

function isRecipe(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeNames((value as Record<string, unknown>)['@type']).includes('recipe')
  );
}

function collectObjects(value: unknown, out: Record<string, unknown>[]): void {
  if (Array.isArray(value)) {
    for (const entry of value) {
      collectObjects(entry, out);
    }
    return;
  }
  if (typeof value !== 'object' || value === null) {
    return;
  }
  const object = value as Record<string, unknown>;
  out.push(object);
  const graph = object['@graph'];
  if (graph !== undefined) {
    collectObjects(graph, out);
  }
}

function parseJsonBlocks(html: string): unknown[] {
  const blocks: unknown[] = [];
  for (const match of html.matchAll(SCRIPT_PATTERN)) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    try {
      blocks.push(JSON.parse(raw));
    } catch {
      // Ignore malformed JSON-LD blocks.
    }
  }
  return blocks;
}

function stepText(value: unknown): string | null {
  if (typeof value === 'string') return asText(value);
  if (typeof value !== 'object' || value === null) return null;
  const object = value as Record<string, unknown>;
  return asText(object['text']) ?? asText(object['name']) ?? asText(object['description']);
}

function parseInstructions(value: unknown): RecipeInstructionItem[] {
  const items: RecipeInstructionItem[] = [];
  for (const entry of asArray(value)) {
    if (typeof entry === 'string') {
      const text = asText(entry);
      if (text) items.push({ kind: 'step', text });
      continue;
    }
    if (typeof entry !== 'object' || entry === null) continue;
    const object = entry as Record<string, unknown>;
    const types = typeNames(object['@type']);
    if (types.includes('howtosection')) {
      const steps: RecipeInstructionStep[] = [];
      for (const raw of asArray(object['itemListElement'] ?? object['recipeInstructions'])) {
        const text = stepText(raw);
        if (text) steps.push({ kind: 'step', text });
      }
      items.push({ kind: 'section', name: asText(object['name']), steps });
      continue;
    }
    const text = stepText(object);
    if (text) items.push({ kind: 'step', text });
  }
  return items;
}

function parseImages(value: unknown): string[] {
  const urls: string[] = [];
  for (const entry of asArray(value)) {
    if (typeof entry === 'string') {
      const url = asText(entry);
      if (url) urls.push(url);
      continue;
    }
    if (typeof entry === 'object' && entry !== null) {
      const object = entry as Record<string, unknown>;
      const url = asText(object['url']) ?? asText(object['contentUrl']);
      if (url) urls.push(url);
    }
  }
  return urls;
}

function parseAuthor(value: unknown): string | null {
  for (const entry of asArray(value)) {
    if (typeof entry === 'string') {
      const name = asText(entry);
      if (name) return name;
      continue;
    }
    if (typeof entry === 'object' && entry !== null) {
      const name = asText((entry as Record<string, unknown>)['name']);
      if (name) return name;
    }
  }
  return null;
}

function parseYield(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    for (const entry of value) {
      const text = asText(entry);
      if (text) return text;
    }
    return null;
  }
  return asText(value);
}

function toParsedRecipe(object: Record<string, unknown>): ParsedRecipe | null {
  const name = asText(object['name']);
  if (!name) return null;
  const ingredients = asArray(object['recipeIngredient'] ?? object['ingredients'])
    .map((entry) => asText(entry))
    .filter((entry): entry is string => entry !== null);
  return {
    name,
    description: asText(object['description']),
    yieldText: parseYield(object['recipeYield']),
    ingredients,
    instructions: parseInstructions(object['recipeInstructions']),
    prepTime: asText(object['prepTime']),
    cookTime: asText(object['cookTime']),
    totalTime: asText(object['totalTime']),
    author: parseAuthor(object['author']),
    images: parseImages(object['image']),
  };
}

export function extractSchemaOrgRecipes(html: string): ParsedRecipe[] {
  const objects: Record<string, unknown>[] = [];
  for (const block of parseJsonBlocks(html)) {
    collectObjects(block, objects);
  }
  const recipes: ParsedRecipe[] = [];
  const seen = new Set<string>();
  for (const object of objects) {
    if (!isRecipe(object)) continue;
    const recipe = toParsedRecipe(object);
    if (!recipe) continue;
    const key = `${recipe.name}|${recipe.ingredients.join('|')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    recipes.push(recipe);
  }
  return recipes;
}

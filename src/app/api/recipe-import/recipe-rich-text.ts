import type { ParsedRecipe, RecipeInstructionItem } from './schema-org';

export interface RichTextBlock {
  readonly kind: 'heading' | 'paragraph' | 'numbered' | 'bullet';
  readonly text: string;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function formatDuration(iso: string | null): string | null {
  if (!iso) return null;
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/i.exec(iso.trim());
  if (!match) return iso;
  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3] ?? 0);
  const parts: string[] = [];
  if (days > 0) parts.push(`${String(days)}d`);
  if (hours > 0) parts.push(`${String(hours)}h`);
  if (minutes > 0) parts.push(`${String(minutes)}m`);
  return parts.length > 0 ? parts.join(' ') : iso;
}

export function attributedBlock(
  recipe: Pick<ParsedRecipe, 'prepTime' | 'cookTime' | 'totalTime' | 'author'>,
  sourceUrl: string | null,
): string | null {
  const lines: string[] = [];
  const prep = formatDuration(recipe.prepTime);
  const cook = formatDuration(recipe.cookTime);
  const total = formatDuration(recipe.totalTime);
  const times = [
    prep ? `Prep ${prep}` : null,
    cook ? `Cook ${cook}` : null,
    total ? `Total ${total}` : null,
  ]
    .filter((entry): entry is string => entry !== null)
    .join(' · ');
  if (times) lines.push(times);
  if (recipe.author) lines.push(`Author: ${recipe.author}`);
  if (sourceUrl) lines.push(`Source: ${sourceUrl}`);
  return lines.length > 0 ? lines.join('\n') : null;
}

export function instructionBlocks(instructions: readonly RecipeInstructionItem[]): RichTextBlock[] {
  const blocks: RichTextBlock[] = [];
  let stepNumber = 1;
  for (const item of instructions) {
    if (item.kind === 'section') {
      if (item.name) blocks.push({ kind: 'heading', text: item.name });
      for (const step of item.steps) {
        blocks.push({ kind: 'numbered', text: `${String(stepNumber)}. ${step.text}` });
        stepNumber += 1;
      }
      continue;
    }
    blocks.push({ kind: 'numbered', text: `${String(stepNumber)}. ${item.text}` });
    stepNumber += 1;
  }
  return blocks;
}

export function appendNotes(html: string, notes: readonly string[]): string {
  if (!notes.length) return html;
  const items = notes.map((note) => `<li>${escapeHtml(note)}</li>`).join('');
  return `${html}<p><strong>Notes</strong></p><ul>${items}</ul>`;
}

export function buildPreparationHtml(recipe: ParsedRecipe, sourceUrl: string | null): string {
  const parts: string[] = [];
  if (recipe.description) {
    parts.push(`<p>${escapeHtml(recipe.description)}</p>`);
  }
  const attribution = attributedBlock(recipe, sourceUrl);
  if (attribution) {
    const lines = attribution
      .split('\n')
      .map((line) => `<p>${escapeHtml(line)}</p>`)
      .join('');
    parts.push(`<p><strong>Source</strong></p>${lines}`);
  }
  interface Run {
    kind: 'numbered' | 'bullet';
    items: string[];
  }
  const state: { run: Run | null } = { run: null };
  const flush = (): void => {
    const current = state.run;
    if (!current) return;
    const tag = current.kind === 'numbered' ? 'ol' : 'ul';
    parts.push(
      `<${tag}>${current.items.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</${tag}>`,
    );
    state.run = null;
  };
  for (const block of instructionBlocks(recipe.instructions)) {
    if (block.kind === 'heading' || block.kind === 'paragraph') {
      flush();
      parts.push(
        block.kind === 'heading'
          ? `<h3>${escapeHtml(block.text)}</h3>`
          : `<p>${escapeHtml(block.text)}</p>`,
      );
      continue;
    }
    const text = block.kind === 'numbered' ? block.text.replace(/^\d+\.\s*/, '') : block.text;
    const current = state.run;
    if (current?.kind === block.kind) current.items.push(text);
    else {
      flush();
      state.run = { kind: block.kind, items: [text] };
    }
  }
  flush();
  return parts.join('');
}

export function parseServingsFromYield(yieldText: string | null): number | null {
  if (!yieldText) return null;
  const text = yieldText.trim();
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  return Number.isInteger(value) && value > 0 ? value : null;
}

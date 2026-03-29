import type { InteractiveElement } from './types.js';
import { createHash } from 'crypto';

// Hard token cap for DOM summary sent to LLM
const MAX_DOM_TOKENS = 4000;
// Approximate: 1 token ≈ 4 chars for English text
const CHARS_PER_TOKEN = 4;
const MAX_DOM_CHARS = MAX_DOM_TOKENS * CHARS_PER_TOKEN;

/**
 * Extract interactive elements from a Playwright page.
 * Returns structured InteractiveElement[] and a plain-text DOM summary.
 */
export async function extractPageState(page: any): Promise<{ elements: InteractiveElement[]; domSummary: string }> {
  const elements: InteractiveElement[] = await page.evaluate(() => {
    const selectors = 'a, button, input, select, textarea, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [onclick]';
    const nodes = Array.from(document.querySelectorAll(selectors));

    return nodes.slice(0, 200).map((el: Element) => ({
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute('role'),
      text: (el as HTMLElement).innerText?.trim().slice(0, 100) || null,
      name: el.getAttribute('name'),
      type: el.getAttribute('type'),
      href: (el as HTMLAnchorElement).href || el.getAttribute('href'),
      testid: el.getAttribute('data-testid'),
      placeholder: el.getAttribute('placeholder'),
    }));
  });

  // Build plain-text DOM summary, prioritizing interactive elements
  const lines: string[] = [];

  // Add page title
  const title: string = await page.title();
  lines.push(`Page: ${title}`);
  lines.push(`URL: ${page.url()}`);
  lines.push('');
  lines.push('Interactive elements:');

  for (const el of elements) {
    const parts: string[] = [`[${el.tag}]`];
    if (el.role) parts.push(`role=${el.role}`);
    if (el.type) parts.push(`type=${el.type}`);
    if (el.text) parts.push(`"${el.text}"`);
    if (el.placeholder) parts.push(`placeholder="${el.placeholder}"`);
    if (el.href && el.href !== 'javascript:void(0)') parts.push(`href=${el.href}`);
    if (el.testid) parts.push(`testid=${el.testid}`);
    if (el.name) parts.push(`name=${el.name}`);
    lines.push('  ' + parts.join(' '));
  }

  let domSummary = lines.join('\n');

  // Hard cap at MAX_DOM_CHARS
  if (domSummary.length > MAX_DOM_CHARS) {
    domSummary = domSummary.slice(0, MAX_DOM_CHARS) + '\n... [truncated at 4000 token limit]';
  }

  return { elements, domSummary };
}

/**
 * Compute a stable hash of the interactive element set.
 * Used for DOM-state-aware BFS: if hash changes >30%, treat as new state.
 */
export function computeStateHash(elements: InteractiveElement[]): string {
  // Create a fingerprint from each element's key attributes
  const fingerprints = elements.map(el =>
    [el.tag, el.role, el.text?.slice(0, 50), el.type, el.testid, el.name].filter(Boolean).join('|')
  ).sort(); // sort for stability regardless of DOM order

  const content = fingerprints.join('\n');
  return createHash('sha256').update(content).digest('hex').slice(0, 16);
}

/**
 * Compute what fraction of elements changed between two states.
 * Returns 0.0 (identical) to 1.0 (completely different).
 */
export function computeStateDiff(a: InteractiveElement[], b: InteractiveElement[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0 || b.length === 0) return 1;

  const aSet = new Set(a.map(el => [el.tag, el.text?.slice(0, 50), el.testid, el.name].filter(Boolean).join('|')));
  const bSet = new Set(b.map(el => [el.tag, el.text?.slice(0, 50), el.testid, el.name].filter(Boolean).join('|')));

  let intersection = 0;
  for (const item of aSet) {
    if (bSet.has(item)) intersection++;
  }

  const union = aSet.size + bSet.size - intersection;
  return union === 0 ? 0 : 1 - intersection / union;
}

/**
 * Parse a strategy string like "role:button/Submit" into a usable locator.
 */
export function parseStrategy(strategy: string): { type: string; role?: string; value: string } {
  const colonIdx = strategy.indexOf(':');
  if (colonIdx === -1) return { type: 'css', value: strategy };

  const type = strategy.slice(0, colonIdx);
  const rest = strategy.slice(colonIdx + 1);

  if (type === 'role') {
    const slashIdx = rest.indexOf('/');
    if (slashIdx !== -1) {
      return { type: 'role', role: rest.slice(0, slashIdx), value: rest.slice(slashIdx + 1) };
    }
    return { type: 'role', value: rest };
  }

  return { type, value: rest };
}

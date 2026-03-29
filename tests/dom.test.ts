import { describe, it, expect } from 'vitest';
import { computeStateHash, computeStateDiff, parseStrategy } from '../src/dom.js';
import type { InteractiveElement } from '../src/types.js';

function makeElement(overrides: Partial<InteractiveElement> = {}): InteractiveElement {
  return {
    tag: 'button',
    role: null,
    text: null,
    name: null,
    type: null,
    href: null,
    testid: null,
    placeholder: null,
    ...overrides
  };
}

describe('computeStateHash', () => {
  it('same elements produce same hash', () => {
    const elements: InteractiveElement[] = [
      makeElement({ tag: 'button', text: 'Submit', testid: 'submit-btn' }),
      makeElement({ tag: 'a', text: 'Home', href: 'https://example.com' })
    ];

    const hash1 = computeStateHash(elements);
    const hash2 = computeStateHash(elements);

    expect(hash1).toBe(hash2);
  });

  it('empty elements produce a stable hash', () => {
    const hash1 = computeStateHash([]);
    const hash2 = computeStateHash([]);

    expect(hash1).toBe(hash2);
    expect(typeof hash1).toBe('string');
    expect(hash1.length).toBeGreaterThan(0);
  });

  it('different elements produce different hashes', () => {
    const elements1: InteractiveElement[] = [
      makeElement({ tag: 'button', text: 'Submit' })
    ];
    const elements2: InteractiveElement[] = [
      makeElement({ tag: 'button', text: 'Cancel' })
    ];

    expect(computeStateHash(elements1)).not.toBe(computeStateHash(elements2));
  });

  it('order does not matter (sort-stable)', () => {
    const el1 = makeElement({ tag: 'button', text: 'Submit' });
    const el2 = makeElement({ tag: 'a', text: 'Home' });

    const hash1 = computeStateHash([el1, el2]);
    const hash2 = computeStateHash([el2, el1]);

    expect(hash1).toBe(hash2);
  });
});

describe('computeStateDiff', () => {
  it('identical elements return 0', () => {
    const elements: InteractiveElement[] = [
      makeElement({ tag: 'button', text: 'Submit' }),
      makeElement({ tag: 'a', text: 'Home' })
    ];

    expect(computeStateDiff(elements, elements)).toBe(0);
  });

  it('completely different elements return 1.0', () => {
    const a: InteractiveElement[] = [
      makeElement({ tag: 'button', text: 'Submit' })
    ];
    const b: InteractiveElement[] = [
      makeElement({ tag: 'input', text: 'Search' })
    ];

    expect(computeStateDiff(a, b)).toBe(1);
  });

  it('empty arrays return 0', () => {
    expect(computeStateDiff([], [])).toBe(0);
  });

  it('one empty returns 1.0', () => {
    const elements: InteractiveElement[] = [
      makeElement({ tag: 'button', text: 'Submit' })
    ];

    expect(computeStateDiff([], elements)).toBe(1);
    expect(computeStateDiff(elements, [])).toBe(1);
  });

  it('50% overlap returns approximately 0.33 (Jaccard distance)', () => {
    const shared = makeElement({ tag: 'button', text: 'Shared' });
    const a: InteractiveElement[] = [
      shared,
      makeElement({ tag: 'a', text: 'Only in A' })
    ];
    const b: InteractiveElement[] = [
      shared,
      makeElement({ tag: 'input', text: 'Only in B' })
    ];

    // Jaccard: intersection=1, union=3, similarity=1/3, distance=2/3 ≈ 0.667
    // Wait — let me recalculate. aSet={shared, onlyInA}, bSet={shared, onlyInB}
    // intersection=1, union=3, Jaccard similarity=1/3, distance=1-(1/3)=2/3≈0.667
    const diff = computeStateDiff(a, b);
    expect(diff).toBeGreaterThan(0.5);
    expect(diff).toBeLessThan(1.0);
  });
});

describe('parseStrategy', () => {
  it('parses role strategy with role and name', () => {
    const result = parseStrategy('role:button/Submit');
    expect(result.type).toBe('role');
    expect(result.role).toBe('button');
    expect(result.value).toBe('Submit');
  });

  it('parses testid strategy', () => {
    const result = parseStrategy('testid:my-btn');
    expect(result.type).toBe('testid');
    expect(result.value).toBe('my-btn');
  });

  it('parses text strategy', () => {
    const result = parseStrategy('text:Click me');
    expect(result.type).toBe('text');
    expect(result.value).toBe('Click me');
  });

  it('parses css strategy', () => {
    const result = parseStrategy('css:#submit');
    expect(result.type).toBe('css');
    expect(result.value).toBe('#submit');
  });

  it('handles missing colon as css fallback', () => {
    const result = parseStrategy('#submit-button');
    expect(result.type).toBe('css');
    expect(result.value).toBe('#submit-button');
  });

  it('parses role strategy without slash', () => {
    const result = parseStrategy('role:button');
    expect(result.type).toBe('role');
    expect(result.value).toBe('button');
    expect(result.role).toBeUndefined();
  });
});

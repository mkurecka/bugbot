import { describe, it, expect } from 'vitest';
import type { BugFinding, BugReport, Config, CostTracker, InteractiveElement, PageSnapshot } from '../src/types.js';

describe('types', () => {
  it('BugFinding has the correct shape', () => {
    const bug: BugFinding = {
      id: 'BUG-001',
      title: 'Test bug',
      severity: 'high',
      category: 'Functional',
      description: 'Something broke',
      url: 'https://example.com',
      reproSteps: ['Step 1', 'Step 2'],
      screenshotPath: null,
      consoleLogs: [],
      element: null,
      timestamp: Date.now()
    };

    expect(bug.id).toBe('BUG-001');
    expect(bug.severity).toBe('high');
    expect(bug.category).toBe('Functional');
  });

  it('CostTracker initializes correctly', () => {
    const cost: CostTracker = {
      totalTokensIn: 100,
      totalTokensOut: 50,
      estimatedCost: 0.001
    };

    expect(cost.totalTokensIn).toBe(100);
    expect(cost.estimatedCost).toBeGreaterThan(0);
  });

  it('Config has all required fields', () => {
    const config: Config = {
      url: 'https://example.com',
      provider: 'claude',
      maxSteps: 20,
      maxDepth: 3,
      timeout: 120,
      delay: 500,
      maxCost: null,
      cookiesFile: null,
      outputDir: './output',
      maxScreenshots: 50,
      headed: false,
      verbose: false
    };

    expect(config.provider).toBe('claude');
    expect(config.maxCost).toBeNull();
  });

  it('PageSnapshot has the correct shape', () => {
    const snapshot: PageSnapshot = {
      url: 'https://example.com',
      depth: 0,
      screenshot: null,
      screenshotPath: null,
      domSummary: 'Page: Example',
      elements: [],
      consoleLogs: [],
      stateHash: 'abc123',
      timestamp: Date.now()
    };

    expect(snapshot.depth).toBe(0);
    expect(snapshot.screenshot).toBeNull();
  });
});

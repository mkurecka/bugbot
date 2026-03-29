import { describe, it, expect, vi } from 'vitest';
import { analyzePage } from '../src/analyzer.js';
import type { PageSnapshot, BugFinding, CostTracker } from '../src/types.js';
import type { LLMClient } from '../src/llm/client.js';

function makeSnapshot(overrides: Partial<PageSnapshot> = {}): PageSnapshot {
  return {
    url: 'https://example.com',
    depth: 0,
    screenshot: Buffer.from('fake-screenshot-data'),
    screenshotPath: '/tmp/screenshot.jpg',
    domSummary: 'Page: Example\nURL: https://example.com',
    elements: [],
    consoleLogs: [],
    stateHash: 'abc123',
    timestamp: Date.now(),
    ...overrides
  };
}

function makeMockBug(overrides: Partial<BugFinding> = {}): BugFinding {
  return {
    id: '',
    title: 'Test bug',
    severity: 'high',
    category: 'Functional',
    description: 'Something broke',
    url: '',
    reproSteps: ['Step 1'],
    screenshotPath: null,
    consoleLogs: [],
    element: null,
    timestamp: 0,
    ...overrides
  };
}

function makeZeroCost(): CostTracker {
  return { totalTokensIn: 0, totalTokensOut: 0, estimatedCost: 0 };
}

describe('analyzePage', () => {
  it('returns empty array when snapshot.screenshot is null (critical gap guard)', async () => {
    const mockClient: LLMClient = {
      analyzePage: vi.fn(),
      planActions: vi.fn()
    };

    const snapshot = makeSnapshot({ screenshot: null, screenshotPath: null });
    const result = await analyzePage(snapshot, mockClient, 0);

    expect(result.bugs).toEqual([]);
    expect(mockClient.analyzePage).not.toHaveBeenCalled();
  });

  it('assigns sequential BUG-001, BUG-002 IDs', async () => {
    const rawBugs: BugFinding[] = [
      makeMockBug({ title: 'Bug A' }),
      makeMockBug({ title: 'Bug B' })
    ];

    const mockClient: LLMClient = {
      analyzePage: vi.fn().mockResolvedValue({ bugs: rawBugs, cost: makeZeroCost() }),
      planActions: vi.fn()
    };

    const snapshot = makeSnapshot();
    const result = await analyzePage(snapshot, mockClient, 0);

    expect(result.bugs[0].id).toBe('BUG-001');
    expect(result.bugs[1].id).toBe('BUG-002');
  });

  it('continues sequence from existingCount', async () => {
    const rawBugs: BugFinding[] = [
      makeMockBug({ title: 'Bug C' })
    ];

    const mockClient: LLMClient = {
      analyzePage: vi.fn().mockResolvedValue({ bugs: rawBugs, cost: makeZeroCost() }),
      planActions: vi.fn()
    };

    const snapshot = makeSnapshot();
    const result = await analyzePage(snapshot, mockClient, 5);

    expect(result.bugs[0].id).toBe('BUG-006');
  });

  it('attaches url from snapshot', async () => {
    const rawBugs: BugFinding[] = [makeMockBug()];

    const mockClient: LLMClient = {
      analyzePage: vi.fn().mockResolvedValue({ bugs: rawBugs, cost: makeZeroCost() }),
      planActions: vi.fn()
    };

    const snapshot = makeSnapshot({ url: 'https://myapp.com/dashboard' });
    const result = await analyzePage(snapshot, mockClient, 0);

    expect(result.bugs[0].url).toBe('https://myapp.com/dashboard');
  });

  it('attaches screenshotPath from snapshot', async () => {
    const rawBugs: BugFinding[] = [makeMockBug()];

    const mockClient: LLMClient = {
      analyzePage: vi.fn().mockResolvedValue({ bugs: rawBugs, cost: makeZeroCost() }),
      planActions: vi.fn()
    };

    const screenshot = Buffer.from('data');
    const snapshot = makeSnapshot({
      screenshot,
      screenshotPath: '/tmp/shots/screenshot-1.jpg'
    });
    const result = await analyzePage(snapshot, mockClient, 0);

    expect(result.bugs[0].screenshotPath).toBe('/tmp/shots/screenshot-1.jpg');
  });

  it('returns cost from client', async () => {
    const rawBugs: BugFinding[] = [];
    const cost: CostTracker = { totalTokensIn: 1000, totalTokensOut: 200, estimatedCost: 0.006 };

    const mockClient: LLMClient = {
      analyzePage: vi.fn().mockResolvedValue({ bugs: rawBugs, cost }),
      planActions: vi.fn()
    };

    const snapshot = makeSnapshot();
    const result = await analyzePage(snapshot, mockClient, 0);

    expect(result.cost.totalTokensIn).toBe(1000);
    expect(result.cost.estimatedCost).toBe(0.006);
  });
});

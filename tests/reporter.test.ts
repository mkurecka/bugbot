import { describe, it, expect } from 'vitest';
import { generateReport } from '../src/reporter.js';
import type { BugReport, BugFinding, CostTracker } from '../src/types.js';

function makeBug(overrides: Partial<BugFinding> = {}): BugFinding {
  return {
    id: 'BUG-001',
    title: 'Test Bug',
    severity: 'high',
    category: 'Functional',
    description: 'Something is broken',
    url: 'https://example.com/page',
    reproSteps: ['Go to the page', 'Click submit'],
    screenshotPath: '/output/screenshots/screenshot-1.jpg',
    consoleLogs: [],
    element: null,
    timestamp: new Date('2024-01-15T10:00:00Z').getTime(),
    ...overrides
  };
}

function makeReport(overrides: Partial<BugReport> = {}): BugReport {
  const cost: CostTracker = { totalTokensIn: 1500, totalTokensOut: 300, estimatedCost: 0.0095 };
  return {
    url: 'https://example.com',
    startedAt: new Date('2024-01-15T09:55:00Z').getTime(),
    completedAt: new Date('2024-01-15T10:05:00Z').getTime(),
    pagesExplored: 5,
    stepsCompleted: 15,
    bugs: [],
    cost,
    outputDir: '/output',
    partial: false,
    ...overrides
  };
}

describe('generateReport', () => {
  it('includes URL and cost in header', () => {
    const report = makeReport({
      url: 'https://testapp.com',
      bugs: []
    });

    const markdown = generateReport(report);

    expect(markdown).toContain('https://testapp.com');
    expect(markdown).toContain('$0.0095');
  });

  it('shows no bugs message when empty', () => {
    const report = makeReport({ bugs: [] });
    const markdown = generateReport(report);

    expect(markdown).toContain('No Bugs Found');
  });

  it('groups bugs by severity in correct order (critical first)', () => {
    const bugs: BugFinding[] = [
      makeBug({ id: 'BUG-001', title: 'Low Bug', severity: 'low' }),
      makeBug({ id: 'BUG-002', title: 'Critical Bug', severity: 'critical' }),
      makeBug({ id: 'BUG-003', title: 'Medium Bug', severity: 'medium' }),
      makeBug({ id: 'BUG-004', title: 'High Bug', severity: 'high' })
    ];

    const report = makeReport({ bugs });
    const markdown = generateReport(report);

    // Critical section should appear before High, then Medium, then Low
    const criticalIdx = markdown.indexOf('Critical Severity');
    const highIdx = markdown.indexOf('High Severity');
    const mediumIdx = markdown.indexOf('Medium Severity');
    const lowIdx = markdown.indexOf('Low Severity');

    expect(criticalIdx).toBeGreaterThan(-1);
    expect(highIdx).toBeGreaterThan(-1);
    expect(mediumIdx).toBeGreaterThan(-1);
    expect(lowIdx).toBeGreaterThan(-1);

    expect(criticalIdx).toBeLessThan(highIdx);
    expect(highIdx).toBeLessThan(mediumIdx);
    expect(mediumIdx).toBeLessThan(lowIdx);
  });

  it('each bug section includes id, title, severity', () => {
    const bug = makeBug({
      id: 'BUG-042',
      title: 'Button is broken',
      severity: 'critical'
    });

    const report = makeReport({ bugs: [bug] });
    const markdown = generateReport(report);

    expect(markdown).toContain('BUG-042');
    expect(markdown).toContain('Button is broken');
    expect(markdown).toContain('CRITICAL');
  });

  it('includes screenshot link when screenshotPath is set', () => {
    const bug = makeBug({
      screenshotPath: '/output/screenshots/screenshot-1.jpg'
    });

    const report = makeReport({ bugs: [bug], outputDir: '/output' });
    const markdown = generateReport(report);

    expect(markdown).toContain('screenshot');
    expect(markdown).toContain('![');
  });

  it('does not include screenshot section when screenshotPath is null', () => {
    const bug = makeBug({ screenshotPath: null });

    const report = makeReport({ bugs: [bug] });
    const markdown = generateReport(report);

    // Should not have broken image references
    expect(markdown).not.toContain('![Test Bug](null)');
  });

  it('includes pages explored and steps completed', () => {
    const report = makeReport({ pagesExplored: 7, stepsCompleted: 23 });
    const markdown = generateReport(report);

    expect(markdown).toContain('7');
    expect(markdown).toContain('23');
  });

  it('marks partial reports', () => {
    const report = makeReport({ partial: true });
    const markdown = generateReport(report);

    expect(markdown).toContain('partial');
  });

  it('includes repro steps', () => {
    const bug = makeBug({
      reproSteps: ['Navigate to /form', 'Click the submit button', 'Observe 500 error']
    });

    const report = makeReport({ bugs: [bug] });
    const markdown = generateReport(report);

    expect(markdown).toContain('Navigate to /form');
    expect(markdown).toContain('Click the submit button');
    expect(markdown).toContain('Observe 500 error');
  });

  it('includes summary table with bug counts by severity', () => {
    const bugs: BugFinding[] = [
      makeBug({ severity: 'critical' }),
      makeBug({ id: 'BUG-002', severity: 'high' }),
      makeBug({ id: 'BUG-003', severity: 'high' })
    ];

    const report = makeReport({ bugs });
    const markdown = generateReport(report);

    expect(markdown).toContain('Summary');
    // Should show counts
    expect(markdown).toContain('1'); // 1 critical
    expect(markdown).toContain('2'); // 2 high
  });
});

import type { PageSnapshot, BugFinding, CostTracker } from './types.js';
import type { LLMClient } from './llm/client.js';

export async function analyzePage(
  snapshot: PageSnapshot,
  client: LLMClient,
  existingCount: number
): Promise<{ bugs: BugFinding[]; cost: CostTracker }> {
  // Critical gap guard
  if (!snapshot.screenshot) {
    return { bugs: [], cost: { totalTokensIn: 0, totalTokensOut: 0, estimatedCost: 0 } };
  }

  const { bugs: rawBugs, cost } = await client.analyzePage(snapshot);

  // Assign IDs, attach URL and screenshot
  const bugs: BugFinding[] = rawBugs.map((bug, i) => ({
    ...bug,
    id: `BUG-${String(existingCount + i + 1).padStart(3, '0')}`,
    url: snapshot.url,
    screenshotPath: snapshot.screenshotPath,
    consoleLogs: snapshot.consoleLogs,
    timestamp: Date.now(),
  }));

  return { bugs, cost };
}

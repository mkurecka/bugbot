import type { PageSnapshot, BugFinding, Action, CostTracker } from '../types.js';

export interface LLMClient {
  /**
   * Analyze a page snapshot for bugs.
   * Uses expensive model (Sonnet / GPT-4o) with screenshot + DOM.
   */
  analyzePage(snapshot: PageSnapshot): Promise<{ bugs: BugFinding[]; cost: CostTracker }>;

  /**
   * Plan next actions given DOM summary (no screenshot, cheap model).
   * Uses cheap model (Haiku / GPT-4o-mini).
   */
  planActions(domSummary: string, url: string): Promise<{ actions: Action[]; cost: CostTracker }>;
}

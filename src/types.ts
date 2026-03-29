export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type BugCategory = 'Visual' | 'Functional' | 'Performance' | 'Accessibility' | 'UX';
export type ActionType = 'click' | 'fill' | 'select' | 'scroll' | 'navigate';
export type Provider = 'claude' | 'openai' | 'claude-cli';

export interface Config {
  url: string;
  provider: Provider;
  maxSteps: number;
  maxDepth: number;
  timeout: number;       // seconds
  delay: number;         // ms between actions
  maxCost: number | null; // dollars, null = no limit
  cookiesFile: string | null;
  outputDir: string;
  maxScreenshots: number;
  headed: boolean;
  verbose: boolean;
}

export interface InteractiveElement {
  tag: string;           // button, a, input, select, form
  role: string | null;   // ARIA role
  text: string | null;   // visible text
  name: string | null;   // name attribute
  type: string | null;   // input type
  href: string | null;   // for links
  testid: string | null; // data-testid
  placeholder: string | null;
}

export interface PageSnapshot {
  url: string;
  depth: number;
  screenshot: Buffer | null;
  screenshotPath: string | null;
  domSummary: string;          // tokenized, hard-capped at 4000 tokens
  elements: InteractiveElement[];
  consoleLogs: string[];
  stateHash: string;
  timestamp: number;
}

export interface LocatorStrategy {
  type: 'role' | 'testid' | 'text' | 'css';
  value: string;
  role?: string;  // for type='role': e.g. 'button'
}

export interface Action {
  type: ActionType;
  element: string;         // natural language description
  value: string | null;    // for fill/select
  reason: string;
  strategies: string[];    // ["role:button/Submit", "testid:submit-btn", "text:Submit", "css:#submit"]
}

export interface BugFinding {
  id: string;              // BUG-001, BUG-002, ...
  title: string;
  severity: Severity;
  category: BugCategory;
  description: string;
  url: string;
  reproSteps: string[];
  screenshotPath: string | null;
  consoleLogs: string[];
  element: string | null;
  timestamp: number;
}

export interface CostTracker {
  totalTokensIn: number;
  totalTokensOut: number;
  estimatedCost: number;  // dollars
}

export interface BugReport {
  url: string;
  startedAt: number;
  completedAt: number;
  pagesExplored: number;
  stepsCompleted: number;
  bugs: BugFinding[];
  cost: CostTracker;
  outputDir: string;
  partial: boolean;       // true if aborted early
}

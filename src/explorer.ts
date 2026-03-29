import * as fs from 'fs';
import * as path from 'path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import type { Config, PageSnapshot, BugFinding, CostTracker, InteractiveElement } from './types.js';
import type { LLMClient } from './llm/client.js';
import { extractPageState, computeStateHash, computeStateDiff, parseStrategy } from './dom.js';
import { analyzePage } from './analyzer.js';

interface QueueItem {
  url: string;
  depth: number;
}

interface ExplorerResult {
  bugs: BugFinding[];
  pagesExplored: number;
  stepsCompleted: number;
  cost: CostTracker;
  partial: boolean;
}

function addCosts(a: CostTracker, b: CostTracker): CostTracker {
  return {
    totalTokensIn: a.totalTokensIn + b.totalTokensIn,
    totalTokensOut: a.totalTokensOut + b.totalTokensOut,
    estimatedCost: a.estimatedCost + b.estimatedCost
  };
}

function parseCookieFile(cookiesFile: string): Array<{ name: string; value: string; domain: string; path: string; httpOnly: boolean; secure: boolean }> {
  const content = fs.readFileSync(cookiesFile, 'utf-8');
  const cookies: Array<{ name: string; value: string; domain: string; path: string; httpOnly: boolean; secure: boolean }> = [];

  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const parts = trimmed.split('\t');
    if (parts.length < 7) continue;

    const [domain, , cookiePath, secure, , name, value] = parts;
    cookies.push({
      domain,
      path: cookiePath,
      secure: secure === 'TRUE',
      httpOnly: false,
      name,
      value
    });
  }

  return cookies;
}

async function resolveLocator(page: Page, strategy: string): Promise<any | null> {
  const parsed = parseStrategy(strategy);

  try {
    switch (parsed.type) {
      case 'role': {
        const locator = page.getByRole(parsed.role as any, { name: parsed.value });
        const count = await locator.count();
        if (count > 0) return locator.first();
        return null;
      }
      case 'testid': {
        const locator = page.getByTestId(parsed.value);
        const count = await locator.count();
        if (count > 0) return locator.first();
        return null;
      }
      case 'text': {
        const locator = page.getByText(parsed.value, { exact: false });
        const count = await locator.count();
        if (count > 0) return locator.first();
        return null;
      }
      case 'css': {
        const locator = page.locator(parsed.value);
        const count = await locator.count();
        if (count > 0) return locator.first();
        return null;
      }
      default:
        return null;
    }
  } catch {
    return null;
  }
}

async function executeAction(
  page: Page,
  action: { type: string; element: string; value: string | null; strategies: string[] }
): Promise<boolean> {
  if (action.type === 'navigate' && action.value) {
    try {
      await page.goto(action.value, { waitUntil: 'domcontentloaded', timeout: 15000 });
      return true;
    } catch {
      return false;
    }
  }

  if (action.type === 'scroll') {
    try {
      await page.evaluate(() => window.scrollBy(0, 500));
      return true;
    } catch {
      return false;
    }
  }

  // Try each strategy in order
  for (const strategy of action.strategies) {
    const locator = await resolveLocator(page, strategy);
    if (!locator) continue;

    try {
      switch (action.type) {
        case 'click':
          await locator.click({ timeout: 5000 });
          return true;
        case 'fill':
          if (action.value !== null) {
            await locator.fill(action.value, { timeout: 5000 });
            return true;
          }
          break;
        case 'select':
          if (action.value !== null) {
            await locator.selectOption(action.value, { timeout: 5000 });
            return true;
          }
          break;
      }
    } catch {
      // Try next strategy
      continue;
    }
  }

  return false;
}

export async function explore(
  startUrl: string,
  config: Config,
  client: LLMClient,
  context: BrowserContext
): Promise<ExplorerResult> {
  const allBugs: BugFinding[] = [];
  let totalCost: CostTracker = { totalTokensIn: 0, totalTokensOut: 0, estimatedCost: 0 };
  let pagesExplored = 0;
  let stepsCompleted = 0;
  let partial = false;

  const visited = new Set<string>();
  const queue: QueueItem[] = [{ url: startUrl, depth: 0 }];

  const screenshotsDir = path.join(config.outputDir, 'screenshots');
  if (!fs.existsSync(screenshotsDir)) {
    fs.mkdirSync(screenshotsDir, { recursive: true });
  }

  let screenshotCount = 0;
  const startTime = Date.now();

  // Parse and inject cookies if provided
  if (config.cookiesFile) {
    try {
      const cookies = parseCookieFile(config.cookiesFile);
      if (cookies.length > 0) {
        await context.addCookies(cookies);
        if (config.verbose) console.log(`[explorer] Injected ${cookies.length} cookies`);
      }
    } catch (err) {
      console.warn(`[explorer] Failed to parse cookies file: ${err}`);
    }
  }

  while (queue.length > 0) {
    // Termination conditions
    if (stepsCompleted >= config.maxSteps) {
      partial = true;
      if (config.verbose) console.log(`[explorer] Max steps (${config.maxSteps}) reached`);
      break;
    }

    const elapsed = (Date.now() - startTime) / 1000;
    if (elapsed >= config.timeout) {
      partial = true;
      if (config.verbose) console.log(`[explorer] Timeout (${config.timeout}s) reached`);
      break;
    }

    if (config.maxCost !== null && totalCost.estimatedCost >= config.maxCost) {
      partial = true;
      if (config.verbose) console.log(`[explorer] Cost limit ($${config.maxCost}) reached`);
      break;
    }

    const item = queue.shift()!;

    if (item.depth > config.maxDepth) {
      continue;
    }

    const page: Page = await context.newPage();
    const consoleLogs: string[] = [];

    page.on('console', msg => {
      const type = msg.type();
      if (type === 'error' || type === 'warning') {
        consoleLogs.push(`[${type.toUpperCase()}] ${msg.text()}`);
      }
    });

    page.on('pageerror', err => {
      consoleLogs.push(`[PAGE ERROR] ${err.message}`);
    });

    try {
      if (config.verbose) console.log(`[explorer] Navigating to ${item.url} (depth=${item.depth})`);

      await page.goto(item.url, { waitUntil: 'domcontentloaded', timeout: config.timeout * 1000 });

      if (config.delay > 0) {
        await page.waitForTimeout(config.delay);
      }

      // Extract DOM state
      const { elements, domSummary } = await extractPageState(page);
      const stateHash = computeStateHash(elements);
      const stateKey = `${page.url()}::${stateHash}`;

      if (visited.has(stateKey)) {
        await page.close();
        continue;
      }
      visited.add(stateKey);

      // Take screenshot
      let screenshot: Buffer | null = null;
      let screenshotPath: string | null = null;

      if (screenshotCount < config.maxScreenshots) {
        const filename = `screenshot-${++screenshotCount}-${Date.now()}.jpg`;
        screenshotPath = path.join(screenshotsDir, filename);
        screenshot = await page.screenshot({ type: 'jpeg', quality: 80 });
        fs.writeFileSync(screenshotPath, screenshot);
      }

      const snapshot: PageSnapshot = {
        url: page.url(),
        depth: item.depth,
        screenshot,
        screenshotPath,
        domSummary,
        elements,
        consoleLogs: [...consoleLogs],
        stateHash,
        timestamp: Date.now()
      };

      pagesExplored++;
      stepsCompleted++;

      // LLM Call 1: Analyze for bugs
      const { bugs, cost: analyzeCost } = await analyzePage(snapshot, client, allBugs.length);
      totalCost = addCosts(totalCost, analyzeCost);

      // For critical/high bugs, take additional evidence screenshot
      for (const bug of bugs) {
        if ((bug.severity === 'critical' || bug.severity === 'high') && screenshotCount < config.maxScreenshots) {
          const evidenceFilename = `evidence-${bug.id}-${Date.now()}.jpg`;
          const evidencePath = path.join(screenshotsDir, evidenceFilename);
          const evidenceScreenshot = await page.screenshot({ type: 'jpeg', quality: 80 });
          fs.writeFileSync(evidencePath, evidenceScreenshot);
          bug.screenshotPath = evidencePath;
          screenshotCount++;
        }
      }

      allBugs.push(...bugs);

      if (config.verbose) {
        console.log(`[explorer] Found ${bugs.length} bugs on ${page.url()}`);
      }

      // Check cost after analysis
      if (config.maxCost !== null && totalCost.estimatedCost >= config.maxCost) {
        partial = true;
        await page.close();
        break;
      }

      // LLM Call 2: Plan next actions
      const { actions, cost: planCost } = await client.planActions(domSummary, page.url());
      totalCost = addCosts(totalCost, planCost);

      if (config.verbose) {
        console.log(`[explorer] Planned ${actions.length} actions`);
      }

      // Save pre-action element state for diff comparison
      let prevElements: InteractiveElement[] = [...elements];

      // Execute up to 5 actions
      const actionsToExecute = actions.slice(0, 5);
      for (const action of actionsToExecute) {
        if (stepsCompleted >= config.maxSteps) {
          partial = true;
          break;
        }

        const elapsed2 = (Date.now() - startTime) / 1000;
        if (elapsed2 >= config.timeout) {
          partial = true;
          break;
        }

        if (config.verbose) {
          console.log(`[explorer] Executing action: ${action.type} on "${action.element}"`);
        }

        const success = await executeAction(page, action);

        if (success) {
          stepsCompleted++;

          if (config.delay > 0) {
            await page.waitForTimeout(Math.min(config.delay, 500));
          }

          // Detect new state via computeStateDiff
          try {
            const { elements: newElements } = await extractPageState(page);
            const diff = computeStateDiff(prevElements, newElements);

            if (diff > 0.3) {
              // Significant state change — treat as new state
              const newHash = computeStateHash(newElements);
              const newStateKey = `${page.url()}::${newHash}`;

              if (!visited.has(newStateKey)) {
                // Take screenshot of new state
                if (screenshotCount < config.maxScreenshots) {
                  const newFilename = `screenshot-${++screenshotCount}-${Date.now()}.jpg`;
                  const newScreenshotPath = path.join(screenshotsDir, newFilename);
                  const newScreenshot = await page.screenshot({ type: 'jpeg', quality: 80 });
                  fs.writeFileSync(newScreenshotPath, newScreenshot);

                  const newSnapshot: PageSnapshot = {
                    url: page.url(),
                    depth: item.depth,
                    screenshot: newScreenshot,
                    screenshotPath: newScreenshotPath,
                    domSummary: (await extractPageState(page)).domSummary,
                    elements: newElements,
                    consoleLogs: [...consoleLogs],
                    stateHash: newHash,
                    timestamp: Date.now()
                  };

                  visited.add(newStateKey);

                  const { bugs: newBugs, cost: newAnalyzeCost } = await analyzePage(newSnapshot, client, allBugs.length);
                  totalCost = addCosts(totalCost, newAnalyzeCost);
                  allBugs.push(...newBugs);
                }
              }

              prevElements = newElements;
            }
          } catch {
            // Page may have navigated away — that's OK
          }
        }
      }

      // Collect new URLs from links, add to BFS queue
      if (item.depth < config.maxDepth) {
        const links: string[] = await page.evaluate((baseUrl: string) => {
          const anchors = Array.from(document.querySelectorAll('a[href]'));
          const urls: string[] = [];

          for (const a of anchors) {
            const href = (a as HTMLAnchorElement).href;
            if (href && href.startsWith(baseUrl) && !href.includes('#') && !href.includes('javascript:')) {
              urls.push(href);
            }
          }

          return [...new Set(urls)].slice(0, 20);
        }, new URL(startUrl).origin);

        for (const link of links) {
          const linkStateKey = `${link}::pending`;
          if (!visited.has(linkStateKey)) {
            queue.push({ url: link, depth: item.depth + 1 });
          }
        }
      }

    } catch (err) {
      if (config.verbose) {
        console.warn(`[explorer] Error on ${item.url}: ${err}`);
      }
    } finally {
      await page.close();
    }
  }

  return { bugs: allBugs, pagesExplored, stepsCompleted, cost: totalCost, partial };
}

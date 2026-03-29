#!/usr/bin/env node
import { Command } from 'commander';
import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { chromium } from 'playwright';
import type { Config, Provider } from './types.js';
import type { LLMClient } from './llm/client.js';
import { ClaudeClient } from './llm/claude.js';
import { OpenAIClient } from './llm/openai.js';
import { ClaudeCLIClient } from './llm/claude-cli.js';
import { explore } from './explorer.js';
import { writeReport } from './reporter.js';

async function ensurePlaywrightBrowser(verbose: boolean): Promise<void> {
  try {
    // Try to find the chromium executable
    execSync('npx playwright install chromium --dry-run 2>/dev/null', { stdio: 'ignore' });
  } catch {
    if (verbose) console.log('[cli] Installing Playwright Chromium...');
    try {
      execSync('npx playwright install chromium', { stdio: verbose ? 'inherit' : 'ignore' });
    } catch (err) {
      console.warn('[cli] Could not install Playwright Chromium automatically. Run: npx playwright install chromium');
    }
  }
}

function createLLMClient(provider: Provider): LLMClient {
  if (provider === 'claude-cli') {
    return new ClaudeCLIClient();
  } else if (provider === 'claude') {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.error('Error: ANTHROPIC_API_KEY environment variable is required for Claude provider.');
      process.exit(2);
    }
    return new ClaudeClient(apiKey);
  } else if (provider === 'openai') {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      console.error('Error: OPENAI_API_KEY environment variable is required for OpenAI provider.');
      process.exit(2);
    }
    return new OpenAIClient(apiKey);
  } else {
    console.error(`Error: Unknown provider "${provider}". Use "claude" or "openai".`);
    process.exit(2);
  }
}

const program = new Command();

program
  .name('bugbot')
  .description('Autonomous AI QA agent — finds bugs in your web app')
  .version('0.1.0')
  .argument('<url>', 'URL of the web app to test')
  .option('--provider <provider>', 'LLM provider: claude, openai, or claude-cli (no API key needed)', 'claude')
  .option('--max-steps <n>', 'Maximum number of steps to take', '20')
  .option('--max-depth <n>', 'Maximum BFS depth from start URL', '5')
  .option('--timeout <seconds>', 'Wall-clock timeout in seconds', '300')
  .option('--delay <ms>', 'Delay between actions in milliseconds', '500')
  .option('--max-cost <dollars>', 'Maximum LLM cost in dollars (null = no limit)')
  .option('--cookies <file>', 'Path to Netscape cookie file')
  .option('--output-dir <dir>', 'Output directory for reports')
  .option('--max-screenshots <n>', 'Maximum number of screenshots to take', '50')
  .option('--headed', 'Run browser in headed mode (visible window)', false)
  .option('--verbose', 'Enable verbose logging', false)
  .action(async (url: string, options: any) => {
    // Validate URL
    try {
      new URL(url);
    } catch {
      console.error(`Error: Invalid URL "${url}"`);
      process.exit(2);
    }

    const provider = options.provider as Provider;
    if (provider !== 'claude' && provider !== 'openai' && provider !== 'claude-cli') {
      console.error(`Error: Unknown provider "${provider}". Use "claude", "openai", or "claude-cli".`);
      process.exit(2);
    }

    // Set up output directory
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const outputDir = options.outputDir || path.join(process.cwd(), `bugbot-report-${timestamp}`);

    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const config: Config = {
      url,
      provider,
      maxSteps: parseInt(options.maxSteps, 10),
      maxDepth: parseInt(options.maxDepth, 10),
      timeout: parseInt(options.timeout, 10),
      delay: parseInt(options.delay, 10),
      maxCost: options.maxCost ? parseFloat(options.maxCost) : null,
      cookiesFile: options.cookies || null,
      outputDir,
      maxScreenshots: parseInt(options.maxScreenshots, 10),
      headed: options.headed,
      verbose: options.verbose
    };

    // Validate cookies file
    if (config.cookiesFile && !fs.existsSync(config.cookiesFile)) {
      console.error(`Error: Cookies file not found: ${config.cookiesFile}`);
      process.exit(2);
    }

    // Ensure Playwright browser is installed
    await ensurePlaywrightBrowser(config.verbose);

    // Create LLM client
    const client = createLLMClient(provider);

    console.log(`\nBugBot v0.1.0`);
    console.log(`Scanning: ${url}`);
    console.log(`Provider: ${provider}`);
    console.log(`Max steps: ${config.maxSteps} | Max depth: ${config.maxDepth} | Timeout: ${config.timeout}s`);
    console.log(`Output: ${outputDir}`);
    console.log('');

    const startedAt = Date.now();

    // Launch browser
    const browser = await chromium.launch({ headless: !config.headed });
    const browserContext = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      userAgent: 'Mozilla/5.0 (compatible; BugBot/0.1.0; +https://github.com/mkurecka/bugbot)'
    });

    let exitCode = 0;

    try {
      // Run explorer
      const result = await explore(url, config, client, browserContext);

      const completedAt = Date.now();

      // Write report
      const report = {
        url,
        startedAt,
        completedAt,
        pagesExplored: result.pagesExplored,
        stepsCompleted: result.stepsCompleted,
        bugs: result.bugs,
        cost: result.cost,
        outputDir,
        partial: result.partial
      };

      writeReport(report);

      // Print summary
      console.log('');
      console.log('─'.repeat(50));
      console.log(`Scan complete!`);
      console.log(`Pages explored: ${result.pagesExplored}`);
      console.log(`Steps completed: ${result.stepsCompleted}`);
      console.log(`Bugs found: ${result.bugs.length}`);
      console.log(`Cost: $${result.cost.estimatedCost.toFixed(4)}`);
      console.log(`Report: ${path.join(outputDir, 'report.md')}`);

      if (result.partial) {
        console.log('⚠️  Scan was partial (limit reached)');
      }

      if (result.bugs.length > 0) {
        console.log('');
        console.log('Bugs found:');
        for (const bug of result.bugs) {
          console.log(`  ${bug.id} [${bug.severity.toUpperCase()}] ${bug.title}`);
        }
        exitCode = 1;
      } else {
        console.log('No bugs found!');
        exitCode = 0;
      }

    } catch (err) {
      console.error(`\nError during scan: ${err}`);
      exitCode = 2;
    } finally {
      await browserContext.close();
      await browser.close();
    }

    process.exit(exitCode);
  });

program.parse();

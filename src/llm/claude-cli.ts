/**
 * ClaudeCLIClient — uses `claude -p` subprocess instead of direct API.
 * No API key required; uses Claude Code's existing authentication.
 * Text-only mode: sends DOM summary + console logs (no screenshots).
 * JSON extracted from plain text output via regex.
 */

import { execSync } from 'child_process';
import type { LLMClient } from './client.js';
import type { PageSnapshot, BugFinding, Action, CostTracker } from '../types.js';

const ZERO_COST: CostTracker = { totalTokensIn: 0, totalTokensOut: 0, estimatedCost: 0 };

function runClaude(prompt: string, timeoutMs = 60000): string {
  try {
    const result = execSync(
      `claude -p --output-format text`,
      {
        input: prompt,
        encoding: 'utf8',
        timeout: timeoutMs,
        maxBuffer: 4 * 1024 * 1024, // 4MB
        env: { ...process.env },
      }
    );
    return result.trim();
  } catch (err: any) {
    throw new Error(`claude -p failed: ${err.message}`);
  }
}

function extractJSON(text: string): any {
  // Try to extract JSON from markdown code block first
  const codeBlock = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeBlock) {
    try { return JSON.parse(codeBlock[1].trim()); } catch {}
  }
  // Try raw JSON object
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try { return JSON.parse(jsonMatch[0]); } catch {}
  }
  // Try JSON array
  const arrayMatch = text.match(/\[[\s\S]*\]/);
  if (arrayMatch) {
    try { return JSON.parse(arrayMatch[0]); } catch {}
  }
  throw new Error(`Could not extract JSON from response: ${text.slice(0, 200)}`);
}

export class ClaudeCLIClient implements LLMClient {
  async analyzePage(snapshot: PageSnapshot): Promise<{ bugs: BugFinding[]; cost: CostTracker }> {
    const consolePart = snapshot.consoleLogs.length > 0
      ? `\n\nConsole logs:\n${snapshot.consoleLogs.slice(0, 20).join('\n')}`
      : '';

    const prompt = `You are a QA engineer analyzing a web page for bugs.

URL: ${snapshot.url}
DOM Summary:
${snapshot.domSummary}${consolePart}

Find all bugs on this page. Look for: broken links, missing content, form validation issues, accessibility problems, error messages, console errors, UX problems, performance issues, and anything that looks wrong.

Respond with ONLY a JSON object in this exact format (no markdown, no explanation):
{
  "bugs": [
    {
      "title": "Short bug title",
      "severity": "critical|high|medium|low",
      "category": "Visual|Functional|Performance|Accessibility|UX",
      "description": "Detailed description of the bug",
      "element": "The element or area affected, or null"
    }
  ]
}

If no bugs found, return {"bugs": []}`;

    const raw = runClaude(prompt);
    let parsed: any;
    try {
      parsed = extractJSON(raw);
    } catch {
      return { bugs: [], cost: ZERO_COST };
    }

    const bugs: BugFinding[] = (parsed.bugs || []).map((b: any, i: number) => ({
      id: `BUG-${String(i + 1).padStart(3, '0')}`,
      title: b.title || 'Unknown bug',
      severity: b.severity || 'medium',
      category: b.category || 'Functional',
      description: b.description || '',
      url: snapshot.url,
      reproSteps: [],
      screenshotPath: snapshot.screenshotPath,
      consoleLogs: snapshot.consoleLogs,
      element: b.element || null,
      timestamp: Date.now(),
    }));

    return { bugs, cost: ZERO_COST };
  }

  async planActions(domSummary: string, url: string): Promise<{ actions: Action[]; cost: CostTracker }> {
    const prompt = `You are a QA engineer exploring a web app to find bugs.

Current URL: ${url}
Interactive elements on this page:
${domSummary}

What should a real user try next to explore this page and find potential bugs? Focus on: clicking buttons, filling forms, following links, testing edge cases.

Respond with ONLY a JSON object (no markdown, no explanation):
{
  "actions": [
    {
      "type": "click|fill|select|scroll|navigate",
      "element": "human description of the element",
      "value": "text to type, or null for clicks",
      "reason": "why this action might reveal bugs",
      "strategies": ["role:button/Submit", "text:Submit", "css:button[type=submit]"]
    }
  ]
}

Return 3-5 actions maximum. If no useful actions, return {"actions": []}`;

    const raw = runClaude(prompt);
    let parsed: any;
    try {
      parsed = extractJSON(raw);
    } catch {
      return { actions: [], cost: ZERO_COST };
    }

    const actions: Action[] = (parsed.actions || []).map((a: any) => ({
      type: a.type || 'click',
      element: a.element || '',
      value: a.value || null,
      reason: a.reason || '',
      strategies: a.strategies || [],
    }));

    return { actions, cost: ZERO_COST };
  }
}

import Anthropic from '@anthropic-ai/sdk';
import type { LLMClient } from './client.js';
import type { PageSnapshot, BugFinding, Action, CostTracker } from '../types.js';

// Pricing per million tokens (as of 2024)
const SONNET_INPUT_COST = 3.0 / 1_000_000;
const SONNET_OUTPUT_COST = 15.0 / 1_000_000;
const HAIKU_INPUT_COST = 0.25 / 1_000_000;
const HAIKU_OUTPUT_COST = 1.25 / 1_000_000;

const ANALYZE_MODEL = 'claude-sonnet-4-5';
const PLAN_MODEL = 'claude-haiku-4-5';

const REPORT_BUGS_TOOL: Anthropic.Tool = {
  name: 'report_bugs',
  description: 'Report bugs found on the current page. Only report genuine bugs, not desired behavior.',
  input_schema: {
    type: 'object',
    properties: {
      bugs: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Short descriptive title of the bug' },
            severity: {
              type: 'string',
              enum: ['critical', 'high', 'medium', 'low'],
              description: 'Bug severity level'
            },
            category: {
              type: 'string',
              enum: ['Visual', 'Functional', 'Performance', 'Accessibility', 'UX'],
              description: 'Bug category'
            },
            description: { type: 'string', description: 'Detailed description of the bug' },
            element: { type: ['string', 'null'], description: 'The UI element involved, or null' },
            reproSteps: {
              type: 'array',
              items: { type: 'string' },
              description: 'Steps to reproduce the bug'
            }
          },
          required: ['title', 'severity', 'category', 'description', 'element', 'reproSteps']
        }
      }
    },
    required: ['bugs']
  }
};

const PLAN_ACTIONS_TOOL: Anthropic.Tool = {
  name: 'plan_actions',
  description: 'Plan the next actions to explore the web page and find bugs.',
  input_schema: {
    type: 'object',
    properties: {
      actions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            type: {
              type: 'string',
              enum: ['click', 'fill', 'select', 'scroll', 'navigate'],
              description: 'Type of action to perform'
            },
            element: { type: 'string', description: 'Natural language description of the target element' },
            value: { type: ['string', 'null'], description: 'Value to fill/select, or null for click/scroll' },
            reason: { type: 'string', description: 'Why this action is useful for QA' },
            strategies: {
              type: 'array',
              items: { type: 'string' },
              description: 'Locator strategies in order of preference. Format: "role:button/Submit", "testid:submit-btn", "text:Submit", "css:#submit"'
            }
          },
          required: ['type', 'element', 'value', 'reason', 'strategies']
        },
        maxItems: 5
      }
    },
    required: ['actions']
  }
};

export class ClaudeClient implements LLMClient {
  private client: Anthropic;

  constructor(apiKey?: string) {
    this.client = new Anthropic({ apiKey: apiKey || process.env.ANTHROPIC_API_KEY });
  }

  async analyzePage(snapshot: PageSnapshot): Promise<{ bugs: BugFinding[]; cost: CostTracker }> {
    const zeroCost: CostTracker = { totalTokensIn: 0, totalTokensOut: 0, estimatedCost: 0 };

    if (!snapshot.screenshot) {
      return { bugs: [], cost: zeroCost };
    }

    const base64Image = snapshot.screenshot.toString('base64');

    const systemPrompt = `You are an expert QA engineer performing automated testing. Analyze the web page screenshot and DOM structure for bugs, errors, and usability issues. Be thorough but only report genuine bugs — not intentional design choices.`;

    const userContent: Anthropic.MessageParam['content'] = [
      {
        type: 'image',
        source: {
          type: 'base64',
          media_type: 'image/jpeg',
          data: base64Image
        }
      },
      {
        type: 'text',
        text: `Analyze this web page for bugs and issues.\n\nDOM Summary:\n${snapshot.domSummary}\n\nConsole logs:\n${snapshot.consoleLogs.length > 0 ? snapshot.consoleLogs.join('\n') : 'None'}\n\nURL: ${snapshot.url}\n\nIdentify any bugs, errors, broken elements, accessibility issues, or UX problems. Use the report_bugs tool to report your findings.`
      }
    ];

    const attemptAnalysis = async (): Promise<{ bugs: Omit<BugFinding, 'id' | 'url' | 'screenshotPath' | 'consoleLogs' | 'timestamp'>[]; tokensIn: number; tokensOut: number } | null> => {
      const response = await this.client.messages.create({
        model: ANALYZE_MODEL,
        max_tokens: 4096,
        system: systemPrompt,
        tools: [REPORT_BUGS_TOOL],
        tool_choice: { type: 'any' },
        messages: [{ role: 'user', content: userContent }]
      });

      const toolUse = response.content.find(block => block.type === 'tool_use');
      if (!toolUse || toolUse.type !== 'tool_use') return null;

      const input = toolUse.input as { bugs: Omit<BugFinding, 'id' | 'url' | 'screenshotPath' | 'consoleLogs' | 'timestamp'>[] };
      return {
        bugs: input.bugs || [],
        tokensIn: response.usage.input_tokens,
        tokensOut: response.usage.output_tokens
      };
    };

    let result = await attemptAnalysis();
    if (!result) {
      // Retry once
      result = await attemptAnalysis();
    }

    if (!result) {
      return { bugs: [], cost: zeroCost };
    }

    const cost: CostTracker = {
      totalTokensIn: result.tokensIn,
      totalTokensOut: result.tokensOut,
      estimatedCost: result.tokensIn * SONNET_INPUT_COST + result.tokensOut * SONNET_OUTPUT_COST
    };

    // Cast to BugFinding[] — id/url/screenshotPath/consoleLogs/timestamp will be added by analyzer
    const bugs = result.bugs as unknown as BugFinding[];
    return { bugs, cost };
  }

  async planActions(domSummary: string, url: string): Promise<{ actions: Action[]; cost: CostTracker }> {
    const zeroCost: CostTracker = { totalTokensIn: 0, totalTokensOut: 0, estimatedCost: 0 };

    const systemPrompt = `You are an expert QA engineer. Given a web page's DOM structure, plan 3-5 actions to explore the page and find potential bugs. Focus on form submissions, navigation links, interactive elements, and edge cases.`;

    const userText = `Plan actions to explore this page for QA testing.\n\nURL: ${url}\n\n${domSummary}\n\nPlan up to 5 actions that will help find bugs. Include multiple locator strategies for each element (role, testid, text, css). Format strategies as: "role:button/Submit", "testid:submit-btn", "text:Submit", "css:#submit"`;

    const attemptPlan = async (): Promise<{ actions: Action[]; tokensIn: number; tokensOut: number } | null> => {
      const response = await this.client.messages.create({
        model: PLAN_MODEL,
        max_tokens: 2048,
        system: systemPrompt,
        tools: [PLAN_ACTIONS_TOOL],
        tool_choice: { type: 'any' },
        messages: [{ role: 'user', content: userText }]
      });

      const toolUse = response.content.find(block => block.type === 'tool_use');
      if (!toolUse || toolUse.type !== 'tool_use') return null;

      const input = toolUse.input as { actions: Action[] };
      return {
        actions: input.actions || [],
        tokensIn: response.usage.input_tokens,
        tokensOut: response.usage.output_tokens
      };
    };

    let result = await attemptPlan();
    if (!result) {
      result = await attemptPlan();
    }

    if (!result) {
      return { actions: [], cost: zeroCost };
    }

    const cost: CostTracker = {
      totalTokensIn: result.tokensIn,
      totalTokensOut: result.tokensOut,
      estimatedCost: result.tokensIn * HAIKU_INPUT_COST + result.tokensOut * HAIKU_OUTPUT_COST
    };

    return { actions: result.actions, cost };
  }
}

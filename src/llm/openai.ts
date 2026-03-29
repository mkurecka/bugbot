import OpenAI from 'openai';
import type { LLMClient } from './client.js';
import type { PageSnapshot, BugFinding, Action, CostTracker } from '../types.js';

// Pricing per million tokens (as of 2024)
const GPT4O_INPUT_COST = 5.0 / 1_000_000;
const GPT4O_OUTPUT_COST = 15.0 / 1_000_000;
const GPT4O_MINI_INPUT_COST = 0.15 / 1_000_000;
const GPT4O_MINI_OUTPUT_COST = 0.60 / 1_000_000;

const ANALYZE_MODEL = 'gpt-4o';
const PLAN_MODEL = 'gpt-4o-mini';

const REPORT_BUGS_FUNCTION: OpenAI.Chat.ChatCompletionTool = {
  type: 'function',
  function: {
    name: 'report_bugs',
    description: 'Report bugs found on the current page. Only report genuine bugs, not desired behavior.',
    parameters: {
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
  }
};

const PLAN_ACTIONS_FUNCTION: OpenAI.Chat.ChatCompletionTool = {
  type: 'function',
  function: {
    name: 'plan_actions',
    description: 'Plan the next actions to explore the web page and find bugs.',
    parameters: {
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
                description: 'Locator strategies in order of preference'
              }
            },
            required: ['type', 'element', 'value', 'reason', 'strategies']
          },
          maxItems: 5
        }
      },
      required: ['actions']
    }
  }
};

export class OpenAIClient implements LLMClient {
  private client: OpenAI;

  constructor(apiKey?: string) {
    this.client = new OpenAI({ apiKey: apiKey || process.env.OPENAI_API_KEY });
  }

  async analyzePage(snapshot: PageSnapshot): Promise<{ bugs: BugFinding[]; cost: CostTracker }> {
    const zeroCost: CostTracker = { totalTokensIn: 0, totalTokensOut: 0, estimatedCost: 0 };

    if (!snapshot.screenshot) {
      return { bugs: [], cost: zeroCost };
    }

    const base64Image = snapshot.screenshot.toString('base64');
    const imageUrl = `data:image/jpeg;base64,${base64Image}`;

    const attemptAnalysis = async (): Promise<{ bugs: Omit<BugFinding, 'id' | 'url' | 'screenshotPath' | 'consoleLogs' | 'timestamp'>[]; tokensIn: number; tokensOut: number } | null> => {
      const response = await this.client.chat.completions.create({
        model: ANALYZE_MODEL,
        max_tokens: 4096,
        tools: [REPORT_BUGS_FUNCTION],
        tool_choice: { type: 'function', function: { name: 'report_bugs' } },
        messages: [
          {
            role: 'system',
            content: 'You are an expert QA engineer performing automated testing. Analyze the web page screenshot and DOM structure for bugs, errors, and usability issues. Be thorough but only report genuine bugs.'
          },
          {
            role: 'user',
            content: [
              {
                type: 'image_url',
                image_url: { url: imageUrl, detail: 'high' }
              },
              {
                type: 'text',
                text: `Analyze this web page for bugs and issues.\n\nDOM Summary:\n${snapshot.domSummary}\n\nConsole logs:\n${snapshot.consoleLogs.length > 0 ? snapshot.consoleLogs.join('\n') : 'None'}\n\nURL: ${snapshot.url}\n\nIdentify any bugs, errors, broken elements, accessibility issues, or UX problems.`
              }
            ]
          }
        ]
      });

      const toolCall = response.choices[0]?.message?.tool_calls?.[0];
      if (!toolCall) return null;

      const parsed = JSON.parse(toolCall.function.arguments) as { bugs: Omit<BugFinding, 'id' | 'url' | 'screenshotPath' | 'consoleLogs' | 'timestamp'>[] };
      return {
        bugs: parsed.bugs || [],
        tokensIn: response.usage?.prompt_tokens || 0,
        tokensOut: response.usage?.completion_tokens || 0
      };
    };

    let result = await attemptAnalysis();
    if (!result) {
      result = await attemptAnalysis();
    }

    if (!result) {
      return { bugs: [], cost: zeroCost };
    }

    const cost: CostTracker = {
      totalTokensIn: result.tokensIn,
      totalTokensOut: result.tokensOut,
      estimatedCost: result.tokensIn * GPT4O_INPUT_COST + result.tokensOut * GPT4O_OUTPUT_COST
    };

    const bugs = result.bugs as unknown as BugFinding[];
    return { bugs, cost };
  }

  async planActions(domSummary: string, url: string): Promise<{ actions: Action[]; cost: CostTracker }> {
    const zeroCost: CostTracker = { totalTokensIn: 0, totalTokensOut: 0, estimatedCost: 0 };

    const attemptPlan = async (): Promise<{ actions: Action[]; tokensIn: number; tokensOut: number } | null> => {
      const response = await this.client.chat.completions.create({
        model: PLAN_MODEL,
        max_tokens: 2048,
        tools: [PLAN_ACTIONS_FUNCTION],
        tool_choice: { type: 'function', function: { name: 'plan_actions' } },
        messages: [
          {
            role: 'system',
            content: 'You are an expert QA engineer. Given a web page DOM structure, plan 3-5 actions to explore the page and find potential bugs.'
          },
          {
            role: 'user',
            content: `Plan actions to explore this page for QA testing.\n\nURL: ${url}\n\n${domSummary}\n\nPlan up to 5 actions. Include multiple locator strategies for each element (role, testid, text, css). Format strategies as: "role:button/Submit", "testid:submit-btn", "text:Submit", "css:#submit"`
          }
        ]
      });

      const toolCall = response.choices[0]?.message?.tool_calls?.[0];
      if (!toolCall) return null;

      const parsed = JSON.parse(toolCall.function.arguments) as { actions: Action[] };
      return {
        actions: parsed.actions || [],
        tokensIn: response.usage?.prompt_tokens || 0,
        tokensOut: response.usage?.completion_tokens || 0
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
      estimatedCost: result.tokensIn * GPT4O_MINI_INPUT_COST + result.tokensOut * GPT4O_MINI_OUTPUT_COST
    };

    return { actions: result.actions, cost };
  }
}

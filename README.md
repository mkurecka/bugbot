# BugBot

> Autonomous AI QA agent — finds bugs in your web app

```bash
npx bugbot https://yourapp.com
```

Find bugs. Get reports. Ship faster.

## What it does

BugBot explores your web app like a real user — clicking buttons, filling forms, following links — and uses an LLM to spot what looks wrong. Every bug comes with a screenshot, console logs, and repro steps.

## Usage

```bash
# Quick scan
npx bugbot https://yourapp.com

# With auth
npx bugbot https://yourapp.com/dashboard --cookies ./cookies.txt

# Use OpenAI instead of Claude
npx bugbot https://yourapp.com --provider openai

# Deeper scan, cost cap
npx bugbot https://yourapp.com --max-steps 40 --max-cost 1.00
```

## Options

| Flag | Default | Description |
|------|---------|-------------|
| `--provider` | `claude` | LLM provider: `claude` or `openai` |
| `--max-steps` | `20` | Maximum exploration steps |
| `--max-depth` | `3` | Maximum BFS depth |
| `--timeout` | `120` | Timeout in seconds |
| `--delay` | `500` | Delay between actions (ms) |
| `--max-cost` | none | Cost cap in USD |
| `--cookies` | none | Netscape cookie file for auth |
| `--output-dir` | auto | Report output directory |
| `--max-screenshots` | `50` | Screenshot cap |
| `--headed` | false | Show browser window |
| `--verbose` | false | Verbose logging |

## Requirements

- Node.js 18+
- `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`

## Output

Reports go to `./bugbot-report-<timestamp>/report.md` with screenshots alongside.

## How it works

1. BFS crawl of the app, tracking DOM state hashes to avoid revisiting the same UI state
2. For each page: screenshot + DOM extraction → LLM analysis (Claude Sonnet / GPT-4o) → bug findings
3. Action planning: cheap LLM (Claude Haiku / GPT-4o-mini) suggests next clicks/fills/navigations
4. Markdown report with severity-grouped bugs, repro steps, and screenshots

## License

MIT

import * as fs from 'fs';
import * as path from 'path';
import type { BugReport, BugFinding, Severity } from './types.js';

const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'medium', 'low'];

function formatTimestamp(ts: number): string {
  return new Date(ts).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
}

function formatDuration(startedAt: number, completedAt: number): string {
  const seconds = Math.round((completedAt - startedAt) / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}m ${remainingSeconds}s`;
}

function severityEmoji(severity: Severity): string {
  switch (severity) {
    case 'critical': return '🔴';
    case 'high': return '🟠';
    case 'medium': return '🟡';
    case 'low': return '🟢';
  }
}

function formatBug(bug: BugFinding, outputDir: string): string {
  const lines: string[] = [];

  lines.push(`### ${bug.id}: ${bug.title}`);
  lines.push('');
  lines.push(`- **Severity:** ${severityEmoji(bug.severity)} ${bug.severity.toUpperCase()}`);
  lines.push(`- **Category:** ${bug.category}`);
  lines.push(`- **Page:** ${bug.url}`);
  if (bug.element) {
    lines.push(`- **Element:** \`${bug.element}\``);
  }
  lines.push(`- **Found:** ${formatTimestamp(bug.timestamp)}`);
  lines.push('');
  lines.push('**Description:**');
  lines.push('');
  lines.push(bug.description);
  lines.push('');

  if (bug.reproSteps && bug.reproSteps.length > 0) {
    lines.push('**Repro Steps:**');
    lines.push('');
    bug.reproSteps.forEach((step, i) => {
      lines.push(`${i + 1}. ${step}`);
    });
    lines.push('');
  }

  if (bug.screenshotPath) {
    // Use relative path for screenshot link
    const relPath = path.relative(outputDir, bug.screenshotPath);
    lines.push('**Screenshot:**');
    lines.push('');
    lines.push(`![${bug.title}](${relPath})`);
    lines.push('');
  }

  if (bug.consoleLogs && bug.consoleLogs.length > 0) {
    lines.push('**Console Logs:**');
    lines.push('');
    lines.push('```');
    bug.consoleLogs.forEach(log => lines.push(log));
    lines.push('```');
    lines.push('');
  }

  lines.push('---');
  lines.push('');

  return lines.join('\n');
}

export function generateReport(report: BugReport): string {
  const lines: string[] = [];

  // Header
  lines.push('# BugBot Report');
  lines.push('');
  lines.push(`**URL:** ${report.url}`);
  lines.push(`**Generated:** ${formatTimestamp(report.completedAt)}`);
  lines.push(`**Duration:** ${formatDuration(report.startedAt, report.completedAt)}`);
  lines.push(`**Pages Explored:** ${report.pagesExplored}`);
  lines.push(`**Steps Completed:** ${report.stepsCompleted}`);
  lines.push(`**Bugs Found:** ${report.bugs.length}`);
  lines.push(`**Status:** ${report.partial ? 'partial (aborted early)' : 'complete'}`);
  lines.push(`**Estimated LLM Cost:** $${report.cost.estimatedCost.toFixed(4)}`);
  lines.push(`**Tokens Used:** ${report.cost.totalTokensIn.toLocaleString()} in / ${report.cost.totalTokensOut.toLocaleString()} out`);

  if (report.partial) {
    lines.push('');
    lines.push('> ⚠️ **Partial report (aborted early)** — step limit, time limit, or cost limit reached. Results below are incomplete.');
  }

  lines.push('');

  if (report.bugs.length === 0) {
    lines.push('## No Bugs Found');
    lines.push('');
    lines.push('BugBot did not find any bugs during this scan. That\'s either great news or the scan coverage was limited.');
    lines.push('');
    return lines.join('\n');
  }

  // Summary table
  lines.push('## Summary');
  lines.push('');
  lines.push('| Severity | Count |');
  lines.push('|----------|-------|');

  for (const severity of SEVERITY_ORDER) {
    const count = report.bugs.filter(b => b.severity === severity).length;
    if (count > 0) {
      lines.push(`| ${severityEmoji(severity)} ${severity.charAt(0).toUpperCase() + severity.slice(1)} | ${count} |`);
    }
  }

  lines.push('');

  // Bugs grouped by severity
  for (const severity of SEVERITY_ORDER) {
    const severityBugs = report.bugs.filter(b => b.severity === severity);
    if (severityBugs.length === 0) continue;

    const label = severity.charAt(0).toUpperCase() + severity.slice(1);
    lines.push(`## ${severityEmoji(severity)} ${label} Severity`);
    lines.push('');

    for (const bug of severityBugs) {
      lines.push(formatBug(bug, report.outputDir));
    }
  }

  return lines.join('\n');
}

export function writeReport(report: BugReport): void {
  // Ensure output directory exists
  if (!fs.existsSync(report.outputDir)) {
    fs.mkdirSync(report.outputDir, { recursive: true });
  }

  const content = generateReport(report);
  const reportPath = path.join(report.outputDir, 'report.md');
  fs.writeFileSync(reportPath, content, 'utf-8');
}

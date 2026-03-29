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

  const mdContent = generateReport(report);
  fs.writeFileSync(path.join(report.outputDir, 'report.md'), mdContent, 'utf-8');

  const htmlContent = generateHTMLReport(report);
  fs.writeFileSync(path.join(report.outputDir, 'report.html'), htmlContent, 'utf-8');
}

// ─── HTML Report ─────────────────────────────────────────────────────────────

const SEVERITY_COLOR: Record<string, { bg: string; text: string; border: string; dot: string }> = {
  critical: { bg: '#fff0f0', text: '#b91c1c', border: '#fca5a5', dot: '#ef4444' },
  high:     { bg: '#fff7ed', text: '#c2410c', border: '#fdba74', dot: '#f97316' },
  medium:   { bg: '#fffbeb', text: '#92400e', border: '#fcd34d', dot: '#f59e0b' },
  low:      { bg: '#f0fdf4', text: '#166534', border: '#86efac', dot: '#22c55e' },
};

function screenshotToBase64(filePath: string): string | null {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const ext = path.extname(filePath).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
    const data = fs.readFileSync(filePath).toString('base64');
    return `data:${mime};base64,${data}`;
  } catch {
    return null;
  }
}

function htmlEscape(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function bugCard(bug: BugFinding): string {
  const c = SEVERITY_COLOR[bug.severity] ?? SEVERITY_COLOR.low;
  const img = bug.screenshotPath ? screenshotToBase64(bug.screenshotPath) : null;
  const imgHtml = img
    ? `<img src="${img}" alt="Screenshot" class="ss">`
    : '';
  const logs = bug.consoleLogs?.length
    ? `<div class="logs-label">Console</div><pre class="logs">${htmlEscape(bug.consoleLogs.slice(0, 10).join('\n'))}</pre>`
    : '';
  const steps = bug.reproSteps?.length
    ? `<ol class="steps">${bug.reproSteps.map(s => `<li>${htmlEscape(s)}</li>`).join('')}</ol>`
    : '';
  const elem = bug.element
    ? `<div class="meta-row"><span class="meta-key">Element</span><code class="elem">${htmlEscape(bug.element)}</code></div>`
    : '';

  return `
  <div class="card" style="border-left:4px solid ${c.dot}">
    <div class="card-head" style="background:${c.bg}">
      <span class="badge" style="background:${c.dot};color:#fff">${bug.severity.toUpperCase()}</span>
      <span class="card-title">${htmlEscape(bug.title)}</span>
      <span class="card-id">${bug.id}</span>
    </div>
    <div class="card-body">
      <div class="meta-row"><span class="meta-key">Category</span><span>${htmlEscape(bug.category)}</span></div>
      <div class="meta-row"><span class="meta-key">Page</span><a href="${htmlEscape(bug.url)}" target="_blank">${htmlEscape(bug.url)}</a></div>
      ${elem}
      <p class="desc">${htmlEscape(bug.description)}</p>
      ${steps}
      ${imgHtml}
      ${logs}
    </div>
  </div>`;
}

function severitySection(label: string, bugs: BugFinding[], dot: string): string {
  if (!bugs.length) return '';
  return `
  <div class="section">
    <div class="section-head">
      <span class="dot" style="background:${dot}"></span>
      ${label} <span class="count">${bugs.length}</span>
    </div>
    ${bugs.map(bugCard).join('')}
  </div>`;
}

export function generateHTMLReport(report: BugReport): string {
  const duration = formatDuration(report.startedAt, report.completedAt);
  const cost = `$${report.cost.estimatedCost.toFixed(4)}`;
  const generated = formatTimestamp(report.completedAt);

  const bySeverity = (sev: Severity) => report.bugs.filter(b => b.severity === sev);
  const counts = SEVERITY_ORDER.map(s => ({ s, n: bySeverity(s).length })).filter(x => x.n > 0);

  const summaryBadges = counts.map(({ s, n }) => {
    const c = SEVERITY_COLOR[s];
    return `<span class="sum-badge" style="background:${c.bg};color:${c.text};border:1px solid ${c.border}">${n} ${s}</span>`;
  }).join('');

  const sections = SEVERITY_ORDER.map(s =>
    severitySection(
      s.charAt(0).toUpperCase() + s.slice(1),
      bySeverity(s),
      SEVERITY_COLOR[s].dot,
    )
  ).join('');

  const partialBanner = report.partial
    ? `<div class="banner warn">⚠️ Partial report — scan aborted early (cost limit, time limit, or step limit). Results may be incomplete.</div>`
    : '';

  const emptyState = report.bugs.length === 0
    ? `<div class="empty">✅ No bugs found — either the app is clean or scan coverage was limited.</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>BugBot — ${htmlEscape(report.url)}</title>
<style>
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f4f4f5; color: #18181b; min-height: 100vh; }

/* Top bar */
.topbar { background: #09090b; color: #fff; padding: 0 28px; height: 52px; display: flex; align-items: center; gap: 14px; position: sticky; top: 0; z-index: 10; }
.topbar-logo { font-weight: 800; font-size: 16px; letter-spacing: -.5px; display: flex; align-items: center; gap: 6px; }
.topbar-logo .bug { font-size: 18px; }
.topbar-sep { width: 1px; height: 20px; background: #27272a; }
.topbar-url { font-size: 13px; color: #a1a1aa; font-family: monospace; }
.chip { background: #27272a; color: #a1a1aa; padding: 3px 10px; border-radius: 20px; font-size: 12px; }
.chip.red { background: #450a0a; color: #fca5a5; }
.topbar-right { margin-left: auto; display: flex; gap: 8px; align-items: center; }

/* Layout */
.wrap { max-width: 920px; margin: 0 auto; padding: 32px 20px 60px; }

/* Header card */
.header-card { background: #fff; border: 1px solid #e4e4e7; border-radius: 12px; padding: 24px; margin-bottom: 24px; }
.header-title { font-size: 22px; font-weight: 800; margin-bottom: 14px; }
.meta-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; margin-bottom: 16px; }
.meta-stat { }
.meta-stat .val { font-size: 20px; font-weight: 700; }
.meta-stat .lbl { font-size: 12px; color: #71717a; margin-top: 2px; }
.sum-badges { display: flex; gap: 8px; flex-wrap: wrap; }
.sum-badge { padding: 4px 12px; border-radius: 20px; font-size: 13px; font-weight: 600; }

/* Banners */
.banner { padding: 12px 16px; border-radius: 8px; font-size: 14px; margin-bottom: 20px; }
.banner.warn { background: #fffbeb; border: 1px solid #fcd34d; color: #92400e; }
.empty { background: #f0fdf4; border: 1px solid #86efac; color: #166534; padding: 20px; border-radius: 10px; font-size: 15px; text-align: center; }

/* Sections */
.section { margin-bottom: 32px; }
.section-head { font-size: 15px; font-weight: 700; display: flex; align-items: center; gap: 8px; margin-bottom: 12px; padding-bottom: 10px; border-bottom: 2px solid #e4e4e7; }
.dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
.count { font-weight: 400; color: #71717a; font-size: 14px; }

/* Bug cards */
.card { background: #fff; border: 1px solid #e4e4e7; border-radius: 10px; overflow: hidden; margin-bottom: 14px; }
.card-head { padding: 12px 16px; display: flex; align-items: center; gap: 10px; }
.badge { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 4px; letter-spacing: .5px; flex-shrink: 0; }
.card-title { font-weight: 600; font-size: 14px; flex: 1; }
.card-id { font-size: 12px; color: #71717a; font-family: monospace; flex-shrink: 0; }
.card-body { padding: 14px 16px; border-top: 1px solid #f4f4f5; }
.meta-row { display: flex; align-items: baseline; gap: 8px; font-size: 13px; margin-bottom: 6px; }
.meta-key { color: #71717a; font-size: 12px; min-width: 64px; flex-shrink: 0; }
.meta-row a { color: #6366f1; text-decoration: none; word-break: break-all; }
.elem { background: #f4f4f5; padding: 1px 6px; border-radius: 4px; font-size: 12px; }
.desc { font-size: 13px; line-height: 1.7; color: #3f3f46; margin: 12px 0; }
.steps { font-size: 13px; line-height: 1.8; padding-left: 18px; margin: 8px 0; color: #3f3f46; }
.ss { width: 100%; border-radius: 6px; margin: 12px 0; border: 1px solid #e4e4e7; display: block; }
.logs-label { font-size: 11px; font-weight: 600; color: #71717a; text-transform: uppercase; letter-spacing: .5px; margin-top: 10px; }
.logs { background: #18181b; color: #d4d4d8; padding: 12px; border-radius: 6px; font-size: 12px; font-family: 'SF Mono', monospace; overflow-x: auto; margin-top: 4px; white-space: pre; }

/* Footer */
.footer { text-align: center; font-size: 12px; color: #a1a1aa; margin-top: 40px; }
.footer a { color: #6366f1; text-decoration: none; }
</style>
</head>
<body>

<nav class="topbar">
  <div class="topbar-logo"><span class="bug">🐛</span> BugBot</div>
  <div class="topbar-sep"></div>
  <div class="topbar-url">${htmlEscape(report.url)}</div>
  <div class="topbar-right">
    ${report.bugs.length > 0 ? `<span class="chip red">${report.bugs.length} bugs</span>` : '<span class="chip">✓ clean</span>'}
    <span class="chip">${duration}</span>
    <span class="chip">${cost}</span>
  </div>
</nav>

<div class="wrap">

  <div class="header-card">
    <div class="header-title">Scan Report</div>
    <div class="meta-grid">
      <div class="meta-stat"><div class="val">${report.bugs.length}</div><div class="lbl">Bugs found</div></div>
      <div class="meta-stat"><div class="val">${report.pagesExplored}</div><div class="lbl">Pages explored</div></div>
      <div class="meta-stat"><div class="val">${report.stepsCompleted}</div><div class="lbl">Steps taken</div></div>
      <div class="meta-stat"><div class="val">${duration}</div><div class="lbl">Duration</div></div>
      <div class="meta-stat"><div class="val">${cost}</div><div class="lbl">LLM cost</div></div>
    </div>
    <div class="sum-badges">${summaryBadges || '<span style="font-size:14px;color:#71717a">No bugs found</span>'}</div>
    <div style="font-size:12px;color:#a1a1aa;margin-top:12px">Generated ${generated}</div>
  </div>

  ${partialBanner}
  ${emptyState}
  ${sections}

  <div class="footer">Generated by <a href="https://github.com/mkurecka/bugbot">BugBot</a> — autonomous AI QA agent</div>
</div>

</body>
</html>`;
}

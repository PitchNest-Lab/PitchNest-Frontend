import fs from 'node:fs';
import path from 'node:path';

const UNSAFE_MARKUP_SINK = /\b(?:dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|ReactMarkdown)\b|<\s*Markdown\b/u;

export function hasUnsafeAssessmentMarkupSink(source: string): boolean {
  return UNSAFE_MARKUP_SINK.test(source);
}

function sourceFiles(directory: string): string[] {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const resolved = path.join(directory, entry.name);
    if (entry.isDirectory()) return ['test', 'tests', '__tests__'].includes(entry.name) ? [] : sourceFiles(resolved);
    return /\.(?:ts|tsx|js|jsx)$/u.test(entry.name) && !/\.test\./u.test(entry.name) ? [resolved] : [];
  });
}

/** UI source is text-only by policy; scanning the whole app covers current and future report surfaces. */
export function scanAssessmentReportSources(root = process.cwd()): boolean {
  const files = sourceFiles(path.join(root, 'src'));
  return files.some((file) => hasUnsafeAssessmentMarkupSink(fs.readFileSync(file, 'utf8')));
}

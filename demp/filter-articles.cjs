#!/usr/bin/env node
/**
 * Scan demp/articles recursively, read all JSON files, and filter by rules:
 * 1) title contains "广告"
 * 2) After removing <style>/<script> blocks and all HTML tags, and removing punctuation,
 *    if the number of Chinese characters is less than 200
 *
 * Outputs a summary report under demp/logs/filter-report-<timestamp>.json
 */

const fs = require('fs');
const path = require('path');

const ARTICLES_DIR = path.resolve(__dirname, 'articles');
const LOGS_DIR = path.resolve(__dirname, 'logs');
const OUTPUT_DIR = path.resolve(__dirname, 'articles_filtered');

function ensureDirectoryExists(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function walkDirectory(rootDir) {
  const results = [];
  const stack = [rootDir];
  while (stack.length > 0) {
    const current = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch (_) {
      continue;
    }
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

// Rule 1: title contains "广告"
function ruleTitleContainsAd(article) {
  const title = (article && article.title) || '';
  return title.includes('广告');
}

// Utilities for Rule 2
function stripStyleAndScriptBlocks(html) {
  if (!html) return '';
  // Remove <style>...</style> and <script>...</script> blocks including content
  return html
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
}

function stripAllHtmlTags(html) {
  if (!html) return '';
  // Remove all HTML tags
  return html.replace(/<[^>]*>/g, '');
}

function removePunctuationAndWhitespace(text) {
  if (!text) return '';
  // Remove punctuation/symbols and whitespace; keep letters/numbers/CJK
  return text.replace(/[\p{P}\p{S}\s]+/gu, '');
}

function extractChineseCharacters(text) {
  if (!text) return '';
  // Common CJK ranges
  const matches = text.match(/[\u3400-\u9FFF]/g);
  return matches ? matches.join('') : '';
}

// Rule 2: content after cleaning has fewer than 200 Chinese characters
function ruleContentChineseCharsLt200(article) {
  const content = (article && article.content) || '';
  const contentType = article && article.contentType;
  let text = content;
  if (contentType === 'html' || /<[^>]+>/.test(content)) {
    text = stripStyleAndScriptBlocks(content);
    text = stripAllHtmlTags(text);
  }
  const noPunct = removePunctuationAndWhitespace(text);
  const chineseOnly = extractChineseCharacters(noPunct);
  return chineseOnly.length < 200;
}

function readJsonSafe(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    return { __parse_error: true, __error_message: String(err) };
  }
}

function main() {
  ensureDirectoryExists(LOGS_DIR);
  ensureDirectoryExists(OUTPUT_DIR);
  const allJsonFiles = walkDirectory(ARTICLES_DIR);

  const filteredByRule1 = [];
  const filteredByRule2 = [];
  const parseErrors = [];
  const keptFiles = [];

  for (const filePath of allJsonFiles) {
    const article = readJsonSafe(filePath);
    if (article.__parse_error) {
      parseErrors.push({ file: filePath, error: article.__error_message });
      continue;
    }

    const matchRule1 = ruleTitleContainsAd(article);
    const matchRule2 = ruleContentChineseCharsLt200(article);

    if (matchRule1) filteredByRule1.push(filePath);
    if (matchRule2) filteredByRule2.push(filePath);

    // Exclude any file that matches either rule; otherwise copy to OUTPUT_DIR mirroring structure
    if (!(matchRule1 || matchRule2)) {
      const relative = path.relative(ARTICLES_DIR, filePath);
      const destPath = path.join(OUTPUT_DIR, relative);
      ensureDirectoryExists(path.dirname(destPath));
      try {
        // Copy original content to keep fidelity
        fs.copyFileSync(filePath, destPath);
        keptFiles.push(destPath);
      } catch (err) {
        parseErrors.push({ file: filePath, error: `copy_failed: ${String(err)}` });
      }
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    root: ARTICLES_DIR,
    totals: {
      scannedJsonFiles: allJsonFiles.length,
      parseErrors: parseErrors.length,
      ruleTitleContainsAd: filteredByRule1.length,
      ruleContentChineseCharsLt200: filteredByRule2.length,
      kept: keptFiles.length,
    },
    files: {
      ruleTitleContainsAd: filteredByRule1,
      ruleContentChineseCharsLt200: filteredByRule2,
      kept: keptFiles,
    },
    errors: parseErrors
  };

  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = path.join(LOGS_DIR, `filter-report-${ts}.json`);
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf-8');
  console.log(`Report written: ${outPath}`);
  console.log(`Scanned: ${allJsonFiles.length}, Rule1: ${filteredByRule1.length}, Rule2: ${filteredByRule2.length}, ParseErrors: ${parseErrors.length}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  ruleTitleContainsAd,
  ruleContentChineseCharsLt200,
  stripStyleAndScriptBlocks,
  stripAllHtmlTags,
  removePunctuationAndWhitespace,
  extractChineseCharacters,
};



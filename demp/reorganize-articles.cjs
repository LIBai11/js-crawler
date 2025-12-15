#!/usr/bin/env node
/**
 * Process articles and reorganize by region_city_newspaper > month
 * - Add length field for content length
 * - Clean HTML: keep images and tables, convert p tags to \n
 * - Remove extra newlines
 * - Decode HTML entities and Unicode escapes
 * - Output to final_articles directory
 */

const fs = require('fs');
const path = require('path');

// Use articles_filtered if exists, otherwise use articles
const ARTICLES_FILTERED_DIR = fs.existsSync(path.resolve(__dirname, 'articles_filtered'))
  ? path.resolve(__dirname, 'articles_filtered')
  : path.resolve(__dirname, 'articles');
const OUTPUT_DIR = path.resolve(__dirname, 'final_articles');
const LOGS_DIR = path.resolve(__dirname, 'logs');

function ensureDirectoryExists(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Walk directory recursively to find all JSON files
 */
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

/**
 * Read JSON file safely
 */
function readJsonSafe(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }
}

/**
 * Decode HTML entities (e.g., &nbsp; &amp; &lt; &gt; &quot; &#xxx; &#xXXX;)
 */
function decodeHtmlEntities(text) {
  if (!text) return '';

  // Common named entities
  const entities = {
    '&nbsp;': ' ',
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&apos;': "'",
    '&#39;': "'",
    '&ldquo;': '\u201C',
    '&rdquo;': '\u201D',
    '&lsquo;': '\u2018',
    '&rsquo;': '\u2019',
    '&mdash;': '\u2014',
    '&ndash;': '\u2013',
    '&hellip;': '\u2026',
    '&copy;': '\u00A9',
    '&reg;': '\u00AE',
    '&trade;': '\u2122',
    '&times;': '\u00D7',
    '&divide;': '\u00F7',
    '&deg;': '\u00B0',
    '&plusmn;': '\u00B1',
    '&middot;': '\u00B7',
    '&bull;': '\u2022',
    '&ensp;': ' ',
    '&emsp;': ' ',
    '&thinsp;': ' ',
    '&shy;': '',
    '&zwj;': '',
    '&zwnj;': '',
  };

  let result = text;

  // Replace named entities
  for (const [entity, char] of Object.entries(entities)) {
    result = result.replace(new RegExp(entity, 'gi'), char);
  }

  // Decode decimal numeric entities (&#123;)
  result = result.replace(/&#(\d+);/g, (_, code) => {
    return String.fromCharCode(parseInt(code, 10));
  });

  // Decode hex numeric entities (&#x1A;)
  result = result.replace(/&#x([0-9a-fA-F]+);/g, (_, code) => {
    return String.fromCharCode(parseInt(code, 16));
  });

  return result;
}

/**
 * Decode Unicode escape sequences (e.g., \u4e2d\u6587)
 */
function decodeUnicodeEscapes(text) {
  if (!text) return '';

  // Decode \uXXXX format
  return text.replace(/\\u([0-9a-fA-F]{4})/g, (_, code) => {
    return String.fromCharCode(parseInt(code, 16));
  });
}

/**
 * Remove style and script blocks
 */
function stripStyleAndScriptBlocks(html) {
  if (!html) return '';
  return html
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
}

/**
 * Clean HTML content while keeping images and tables
 * - Keep: img, table, tr, td, th, thead, tbody
 * - Convert p tags to newlines
 * - Remove other HTML tags
 * - Decode HTML entities and Unicode escapes
 */
function cleanHtmlContent(html) {
  if (!html) return '';

  // Remove style and script blocks
  let content = stripStyleAndScriptBlocks(html);

  // Remove HTML comments (including malformed ones)
  content = content.replace(/<!--[\s\S]*?-->/g, '');

  // Remove common problematic patterns like lnSourcePh, enpproperty, etc.
  content = content.replace(/\blnSourcePh[^>]*>/gi, '');
  content = content.replace(/\benpproperty[^>]*>/gi, '');
  content = content.replace(/\benpcontent[^>]*>/gi, '');

  // Remove malformed tags with escaped quotes (e.g., \"style=\"display:none\">)
  content = content.replace(/\\?"[^"\\]*\\?"[^>]*>/g, '');
  content = content.replace(/[a-zA-Z]+\\?"[^"]*\\?"[^>]*>/g, '');

  // Convert br tags to newlines
  content = content.replace(/<br\s*\/?>/gi, '\n');

  // Convert p tags to newlines
  content = content.replace(/<\/p>/gi, '\n');
  content = content.replace(/<p[^>]*>/gi, '');

  // Convert div closing tags to newlines (block elements)
  content = content.replace(/<\/div>/gi, '\n');
  content = content.replace(/<div[^>]*>/gi, '');

  // Keep img tags but simplify them (keep src and alt only)
  content = content.replace(/<img[^>]*src=["']([^"']+)["'][^>]*alt=["']([^"']*)["'][^>]*\/?>/gi, '<img src="$1" alt="$2">');
  content = content.replace(/<img[^>]*src=["']([^"']+)["'][^>]*\/?>/gi, '<img src="$1">');

  // Process tables: keep table structure but clean internal non-table tags
  content = content.replace(/<table[\s\S]*?<\/table>/gi, (tableMatch) => {
    let cleanedTable = tableMatch;

    // Process each cell content
    cleanedTable = cleanedTable.replace(/<(td|th)([^>]*)>([\s\S]*?)<\/(td|th)>/gi, (_, tag, attrs, cellContent, closeTag) => {
      let cleanedCell = cellContent;
      cleanedCell = cleanedCell.replace(/<(?!\/?(table|tr|td|th|thead|tbody|img)\b)[^>]+>/gi, '');
      return `<${tag}${attrs}>${cleanedCell}</${closeTag}>`;
    });

    return cleanedTable;
  });

  // Remove all other HTML tags except img, table, tr, td, th, thead, tbody
  content = content.replace(/<(?!\/?(?:img|table|tr|td|th|thead|tbody)\b)[^>]+>/gi, '');

  // Remove any remaining tag-like fragments (malformed tags)
  content = content.replace(/[a-zA-Z]+["'][^"']*["'][^>]*>/g, '');
  content = content.replace(/<[^>]{0,3}$/g, ''); // Incomplete tags at end
  content = content.replace(/^[^<]{0,3}>/g, ''); // Incomplete tags at start

  // Decode HTML entities
  content = decodeHtmlEntities(content);

  // Decode Unicode escapes
  content = decodeUnicodeEscapes(content);

  // Remove excess whitespace on each line
  content = content.replace(/[ \t]+/g, ' ');

  // Remove excess newlines (more than 2 consecutive)
  content = content.replace(/\n{3,}/g, '\n\n');

  // Remove leading/trailing whitespace on each line
  content = content.split('\n').map(line => line.trim()).join('\n');

  // Trim leading/trailing whitespace
  content = content.trim();

  return content;
}

/**
 * Calculate text length (excluding HTML tags)
 */
function calculateTextLength(content) {
  if (!content) return 0;
  // Remove all HTML tags for length calculation
  const textOnly = content.replace(/<[^>]+>/g, '');
  // Remove whitespace and newlines for accurate count
  return textOnly.replace(/\s+/g, '').length;
}

/**
 * Get region prefix for the article
 * Format: 省份_城市 or 全国 (for national newspapers)
 */
function getRegionPrefix(article) {
  const province = article.province || '';
  const city = article.city || '';

  // National newspapers
  const nationalPapers = [
    '人民日报', '光明日报', '解放军报', '经济日报', '中国青年报',
    '中国教育报', '中国文化报', '中国妇女报', '中国社会报', '工人日报',
    '农村新报', '中华读书报', '文摘报', '人民政协报', '中国财经报',
    '中国改革报', '中国经济导报', '中国消费者报', '中国组织人事报',
    '新华每日电讯', '经济观察报'
  ];

  if (nationalPapers.includes(article.source)) {
    return '全国';
  }

  // Regional newspapers
  if (province && city) {
    return `${province}_${city}`;
  } else if (province) {
    return province;
  } else {
    return '未知';
  }
}

/**
 * Get year-month from date string
 */
function getYearMonth(dateString) {
  if (!dateString) return '未知';

  // Expected format: YYYY-MM-DD
  const match = dateString.match(/^(\d{4})-(\d{2})/);
  if (match) {
    return `${match[1]}-${match[2]}`;
  }

  return '未知';
}

/**
 * Process a single article
 */
function processArticle(article, filePath) {
  if (!article) return null;

  const content = article.content || '';
  const contentType = article.contentType || 'text';

  // Clean content
  let cleanedContent = content;
  if (contentType === 'html' || /<[^>]+>/.test(content)) {
    cleanedContent = cleanHtmlContent(content);
  }

  // Calculate length
  const length = calculateTextLength(cleanedContent);

  // Build processed article
  const processed = {
    title: article.title || '',
    region: getRegionPrefix(article),
    url: article.url || '',
    is_duplicate: article.is_duplicate || false,
    length: length,
    content: cleanedContent,
    source: article.source || '',
    date: article.date || '',
    crawlTime: article.crawlTime || ''
  };

  return processed;
}

/**
 * Main processing function
 */
function main() {
  ensureDirectoryExists(OUTPUT_DIR);
  ensureDirectoryExists(LOGS_DIR);

  console.log('Scanning articles_filtered directory...');
  const allJsonFiles = walkDirectory(ARTICLES_FILTERED_DIR);
  console.log(`Found ${allJsonFiles.length} JSON files`);

  // Group articles by region_city_newspaper and month
  const groupedArticles = new Map();
  let processedCount = 0;
  let errorCount = 0;
  const errors = [];

  for (const filePath of allJsonFiles) {
    const article = readJsonSafe(filePath);
    if (!article) {
      errorCount++;
      errors.push({ file: filePath, error: 'Failed to parse JSON' });
      continue;
    }

    const processed = processArticle(article, filePath);
    if (!processed) {
      errorCount++;
      errors.push({ file: filePath, error: 'Failed to process article' });
      continue;
    }

    // Build group key
    const regionPrefix = getRegionPrefix(article);
    const newspaper = article.source || '未知';
    const yearMonth = getYearMonth(article.date);

    const groupKey = `${regionPrefix}_${newspaper}`;

    if (!groupedArticles.has(groupKey)) {
      groupedArticles.set(groupKey, new Map());
    }

    const monthMap = groupedArticles.get(groupKey);
    if (!monthMap.has(yearMonth)) {
      monthMap.set(yearMonth, []);
    }

    monthMap.get(yearMonth).push(processed);
    processedCount++;
  }

  console.log(`Processed ${processedCount} articles, ${errorCount} errors`);
  console.log(`Writing to final_articles directory...`);

  // Write grouped articles to files
  let writtenFiles = 0;
  for (const [groupKey, monthMap] of groupedArticles.entries()) {
    const groupDir = path.join(OUTPUT_DIR, groupKey);
    ensureDirectoryExists(groupDir);

    for (const [yearMonth, articles] of monthMap.entries()) {
      const outputPath = path.join(groupDir, `${yearMonth}.json`);
      try {
        fs.writeFileSync(outputPath, JSON.stringify(articles, null, 2), 'utf-8');
        writtenFiles++;
      } catch (err) {
        errors.push({ file: outputPath, error: `Write failed: ${String(err)}` });
        errorCount++;
      }
    }
  }

  console.log(`Written ${writtenFiles} month files`);

  // Write summary report
  const report = {
    generatedAt: new Date().toISOString(),
    statistics: {
      totalJsonFiles: allJsonFiles.length,
      processedArticles: processedCount,
      errors: errorCount,
      groupedRegions: groupedArticles.size,
      writtenMonthFiles: writtenFiles
    },
    errors: errors
  };

  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const reportPath = path.join(LOGS_DIR, `reorganize-report-${ts}.json`);
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf-8');

  console.log(`\nSummary:`);
  console.log(`- Total files scanned: ${allJsonFiles.length}`);
  console.log(`- Articles processed: ${processedCount}`);
  console.log(`- Regions grouped: ${groupedArticles.size}`);
  console.log(`- Month files written: ${writtenFiles}`);
  console.log(`- Errors: ${errorCount}`);
  console.log(`\nReport saved: ${reportPath}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  cleanHtmlContent,
  calculateTextLength,
  getRegionPrefix,
  getYearMonth,
  processArticle
};

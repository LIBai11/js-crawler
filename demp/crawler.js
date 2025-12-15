import fs from 'fs/promises';
import path from 'path';
import axios from 'axios';
import * as cheerio from 'cheerio';
import iconv from 'iconv-lite';
import ApiManager from './utils/apiManager.js';
import { dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// 初始化 ApiManager
const apiManager = new ApiManager({
  openai: {
    apiKey: 'c6b58699-3fd3-4497-9aee-ad18e920c24d',
    baseURL: "https://ark.cn-beijing.volces.com/api/v3",
    model: "doubao-seed-1-6-250615"
  },
  request: {
    maxRetries: 1,
  }
});


// 并发控制配置
const CONFIG = {
  // 报纸级别的并发数
  newspaperConcurrency: 10,
  // 日期级别的并发数
  dateConcurrency: 1,
  // 版面级别的并发数
  pageConcurrency: 1,
  // 文章级别的并发数
  articleConcurrency: 3,
  // 是否跳过已存在的文章
  skipExistingArticles: true,
  // 批次间暂停时间（毫秒）
  batchDelay: 100,
  // 报纸间暂停时间（毫秒）
  newspaperDelay: 10,
  // 固定代理地址
  proxyUrl: 'http://127.0.0.1:7890'
};

// 检查日期文件夹是否存在
async function checkDateFolderExists(newspaperName, date, province) {
  try {
    const dateStr = date.toISOString().split('T')[0];
    const dir = path.join(__dirname, 'articles', newspaperName, dateStr);

    await fs.access(dir);
    return true; // 文件夹存在
  } catch (error) {
    return false; // 文件夹不存在
  }
}

// 获取报纸最新的日期文件夹
async function getLatestDateFolder(newspaperName, province) {
  try {
    const newspaperDir = path.join(__dirname, 'articles', newspaperName);

    // 检查报纸目录是否存在
    try {
      await fs.access(newspaperDir);
    } catch (error) {
      return null; // 报纸目录不存在
    }

    const folders = await fs.readdir(newspaperDir, { withFileTypes: true });

    // 过滤出日期格式的文件夹（YYYY-MM-DD）
    const dateFolders = folders
      .filter(dirent => dirent.isDirectory())
      .map(dirent => dirent.name)
      .filter(name => /^\d{4}-\d{2}-\d{2}$/.test(name))
      .sort()
      .reverse(); // 降序排列，最新的在前面

    if (dateFolders.length > 0) {
      return dateFolders[0]; // 返回最新的日期
    }

    return null; // 没有找到日期文件夹
  } catch (error) {
    console.error(`获取 ${newspaperName} 最新日期文件夹失败:`, error.message);
    return null;
  }
}

// 为每个报纸生成固定日期范围并过滤已存在目录
async function generateSmartDateRange(newspaperData, endDate) {
  const province = newspaperData.province || '其他';

  // 固定从2025-09-01开始
  const startDate = new Date('2025-11-01');
  console.log(`📅 ${newspaperData.name}: 固定从 2025-09-01 开始 -> ${endDate.toISOString().split('T')[0]}`);

  // 如果起始日期已经超过结束日期，返回空数组
  if (startDate > endDate) {
    console.log(`📅 ${newspaperData.name}: 起始日期已超过结束日期，跳过`);
    return [];
  }

  // 获取所有日期范围
  const allDates = generateDateRange(startDate, endDate);
  const filteredDates = [];
  let skippedCount = 0;

  // 过滤掉已存在目录的日期
  for (const date of allDates) {
    const dateStr = date.toISOString().split('T')[0];
    const folderExists = await checkDateFolderExists(newspaperData.name, date, province);

    if (folderExists) {
      console.log(`� 跳过 ${newspaperData.name} ${dateStr} - 目录已存在`);
      skippedCount++;
    } else {
      filteredDates.push(date);
    }
  }

  console.log(`� ${newspaperData.name}: 总日期 ${allDates.length} 天, 跳过 ${skippedCount} 天, 需处理 ${filteredDates.length} 天`);
  return filteredDates;
}

// 检查文章是否已存在
async function checkArticleExists(newspaperName, date, title, province) {
  try {
    const dateStr = date.toISOString().split('T')[0];
    const safeTitle = title.replace(/[/\\:*?"<>|]/g, '_');
    const dir = path.join(__dirname, 'articles', newspaperName, dateStr);
    const fileName = `${safeTitle}.json`;
    const filePath = path.join(dir, fileName);

    await fs.access(filePath);
    return true; // 文件存在
  } catch (error) {
    return false; // 文件不存在
  }
}

// 获取已存在的文章标题列表
async function getExistingArticleTitles(newspaperName, date, province) {
  try {
    const dateStr = date.toISOString().split('T')[0];
    const dir = path.join(__dirname, 'articles', newspaperName, dateStr);

    const files = await fs.readdir(dir);
    const titles = files
      .filter(file => file.endsWith('.json'))
      .map(file => {
        // 从文件名还原标题（去掉.json后缀）
        return file.replace(/\.json$/, '');
      });

    return new Set(titles);
  } catch (error) {
    // 目录不存在，返回空集合
    return new Set();
  }
}

// 读取配置文件
async function loadConfig() {
  try {
    const titleContentData = JSON.parse(await fs.readFile(path.join(__dirname, 'newspaper_title_content_paths.json'), 'utf8')).filter(item => item.enable !== false);
    const urlData = JSON.parse(await fs.readFile(path.join(__dirname, 'newspaper_urls.json'), 'utf8'));

    // 创建 URL 映射以便快速查找
    const urlMap = {};
    urlData.forEach(item => {
      urlMap[item.name] = item.templateUrl;
    });

    return { titleContentData, urlMap };
  } catch (error) {
    console.error('读取配置文件失败:', error);
    throw error;
  }
}

// 使用代理管理器获取网页内容
async function fetchWithProxy(url, encoding = 'utf8', useProxy = false) {
  const maxAttempts = 3; // 最多尝试3次
  let lastError = null;
  const startTime = Date.now();

  // 首先尝试使用代理（如果启用）
  if (useProxy) {
    try {
      const axiosConfig = {
        responseType: 'arraybuffer',
        timeout: 30000,
        proxy: {
          protocol: 'http',
          host: '127.0.0.1',
          port: 7890
        }
      };

      console.log(`正在获取: ${url} (编码: ${encoding}, 使用代理: ${CONFIG.proxyUrl})`);

      const res = await axios.get(url, axiosConfig);

      let html;
      if (encoding === 'gbk' || encoding === 'gb2312') {
        html = iconv.decode(res.data, 'gbk');
      } else {
        html = res.data.toString('utf8');
      }

      const totalTime = Date.now() - startTime;
      console.log(`✅ 成功获取 ${url} (耗时: ${totalTime}ms, 使用代理)`);

      if (html && html.trim().length > 0) {
        return html;
      }
      return '';

    } catch (error) {
      console.error(`❌ 代理获取 ${url} 失败:`, error.message);
      console.log('代理失败，尝试直接连接...');
      lastError = error;
    }
  }

  // 尝试直接连接（不使用代理）
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const axiosConfig = {
        responseType: 'arraybuffer',
        timeout: 30000
      };

      console.log(`正在获取: ${url} (尝试 ${attempt + 1}/${maxAttempts}, 编码: ${encoding}, 直接连接)`);

      const res = await axios.get(url, axiosConfig);

      let html;
      if (encoding === 'gbk' || encoding === 'gb2312') {
        html = iconv.decode(res.data, 'gbk');
      } else {
        html = res.data.toString('utf8');
      }

      const totalTime = Date.now() - startTime;
      console.log(`✅ 成功获取 ${url} (耗时: ${totalTime}ms, 直接连接)`);

      if (html && html.trim().length > 0) {
        return html;
      }
      return '';

    } catch (error) {
      lastError = error;
      console.error(`❌ 获取 ${url} 失败 (尝试 ${attempt + 1}/${maxAttempts}):`, error.message);

      // 如果不是最后一次尝试，等待1秒后重试
      if (attempt < maxAttempts - 1) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
  }

  const totalTime = Date.now() - startTime;
  console.error(`❌ 获取 ${url} 最终失败 (总耗时: ${totalTime}ms, 尝试次数: ${maxAttempts + (useProxy ? 1 : 0)})`);
  throw new Error(`获取 ${url} 失败，已尝试 ${maxAttempts + (useProxy ? 1 : 0)} 次: ${lastError?.message}`);
}

// 保持向后兼容的 fetchWithJina 函数
async function fetchWithJina(url, retries = 1, encoding = 'utf8', proxyConfig = null) {
  // 如果传入了旧的 proxyConfig 参数，使用旧逻辑
  if (proxyConfig) {
    return fetchWithProxy(url, encoding, true);
  }

  // 否则使用新的代理管理系统
  return fetchWithProxy(url, encoding);
}

// 生成日期范围
function generateDateRange(startDate, endDate) {
  const dates = [];
  const current = new Date(startDate);
  const end = new Date(endDate);

  while (current <= end) {
    dates.push(new Date(current));
    current.setDate(current.getDate() + 1);
  }

  return dates;
}

// 格式化日期为不同格式
function formatDate(date, format) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  const formats = {
    'yyyy': year,
    'mm': month,
    'dd': day,
    'yyyymm': `${year}${month}`,
    'yyyymmdd': `${year}${month}${day}`
  };

  let result = format;
  Object.keys(formats).forEach(key => {
    result = result.replace(new RegExp(`\\$\\{${key}\\}`, 'g'), formats[key]);
  });

  return result;
}

// 构建文章URL
function buildArticleUrl(baseUrl, href) {
  return resolveUrl(href, baseUrl);
}

// 构建版面URL
function buildPageUrl(baseUrl, href) {
  return resolveUrl(href, baseUrl);
}

// 解析并拼接完整的URL，使用URL构造函数
function resolveUrl(href, baseUrl) {
  if (!href || !baseUrl) {
    return '';
  }

  try {
    // 使用URL构造函数自动处理所有类型的URL
    // 包括：完整URL、协议相对URL、根相对URL、相对URL、锚点、查询参数等
    return new URL(href, baseUrl).href;
  } catch (error) {
    console.error(`URL解析错误 - href: ${href}, baseUrl: ${baseUrl}, error: ${error.message}`);
    return '';
  }
}

// 从HTML中提取文章链接
function extractArticleLinks(html, titlePath, pageUrl) {
  try {
    const $ = cheerio.load(html);

    const articles = [];
    const elements = $(titlePath);

    elements.each((i, element) => {
      const $element = $(element);

      // 检查元素本身是否是链接
      if ($element.is('a')) {
        const href = $element.attr('href');
        const title = $element.text()?.trim();

        if (href && title) {
          const fullUrl = buildArticleUrl(pageUrl, href);
          if (fullUrl) {
            articles.push({
              title,
              url: fullUrl,
              href
            });
          }
        }
      } else {
        // 如果元素不是链接，查找其中的所有链接
        const $links = $element.find('a');

        if ($links.length > 0) {
          // 如果找到多个链接，处理每个链接
          $links.each((j, link) => {
            const $link = $(link);
            const href = $link.attr('href');
            const title = $link.text()?.trim();

            if (href && title) {
              const fullUrl = buildArticleUrl(pageUrl, href);
              if (fullUrl) {
                articles.push({
                  title,
                  url: fullUrl,
                  href
                });
              }
            }
          });
        } else {
          // 如果没有找到链接，尝试查找最近的父级链接
          const $closestLink = $element.closest('a');
          if ($closestLink.length) {
            const href = $closestLink.attr('href');
            const title = $element.text()?.trim();

            if (href && title) {
              const fullUrl = buildArticleUrl(pageUrl, href);
              if (fullUrl) {
                articles.push({
                  title,
                  url: fullUrl,
                  href
                });
              }
            }
          }
        }
      }
    });

    return articles;
  } catch (error) {
    console.error('提取文章链接失败:', error);
    return [];
  }
}

// 从HTML中提取版面链接
function extractPageLinks(html, selector, baseUrl) {
  try {
    const $ = cheerio.load(html);
    const pages = [];
    const elements = $(selector);

    elements.each((i, element) => {
      const $element = $(element);

      // 检查元素本身是否是 a 标签
      if ($element.is('a')) {
        const href = $element.attr('href');
        const text = $element.text()?.trim();

        if (href && text) {
          const fullUrl = buildPageUrl(baseUrl, href);
          if (fullUrl) {
            pages.push({
              text,
              url: fullUrl,
              href
            });
          }
        }
      } else {
        // 如果元素不是 a 标签，查找其中的所有 a 标签
        const $links = $element.find('a');

        if ($links.length > 0) {
          // 如果找到多个链接，处理每个链接
          $links.each((j, link) => {
            const $link = $(link);
            const href = $link.attr('href');
            const text = $link.text()?.trim() || $element.text()?.trim();

            if (href && text) {
              const fullUrl = buildPageUrl(baseUrl, href);
              if (fullUrl) {
                pages.push({
                  text,
                  url: fullUrl,
                  href
                });
              }
            }
          });
        } else {
          // 如果没有找到 a 标签，尝试查找最近的父级 a 标签
          const $closestLink = $element.closest('a');
          if ($closestLink.length > 0) {
            const href = $closestLink.attr('href');
            const text = $element.text()?.trim();

            if (href && text) {
              const fullUrl = buildPageUrl(baseUrl, href);
              if (fullUrl) {
                pages.push({
                  text,
                  url: fullUrl,
                  href
                });
              }
            }
          }
        }
      }
    });

    console.log(`从HTML中提取到 ${pages.length} 个版面链接`);
    return pages;
  } catch (error) {
    console.error('提取版面链接失败:', error);
    return [];
  }
}

// 从文章页面提取内容
async function extractArticleContent(url, contentPath, encoding = 'utf8', useProxy = false) {
  try {
    const html = await fetchWithProxy(url, encoding, useProxy);

    const $ = cheerio.load(html);
    const contentElement = $(contentPath);
    const content = contentElement.html()?.trim() || '';

    return content;
  } catch (error) {
    console.error(`提取文章内容失败 ${url}:`, error);
    return '';
  }
}

// 确保目录存在
async function ensureDir(dirPath) {
  try {
    await fs.mkdir(dirPath, { recursive: true });
  } catch (error) {
    if (error.code !== 'EEXIST') {
      throw error;
    }
  }
}

// 人民日报目标文章标题关键词
const targetTitles = [
  '人民网评',
  '三评',
  '人民财评',
  '人民热评',
  '人民艺起评',
  '人民体谈',
  '社论',
  '本报评论员',
  '任仲平',
  '任平',
  '仲音',
  '今日谈',
  '人民论坛',
  '人民观点',
  '评论员观察',
  '人民时评',
  '现场评论',
  '望海楼',
];

/**
 * 判断人民日报文章是否为目标文章
 */
function isTargetArticle(title) {
  if (!title) return false;
  return targetTitles.some(targetTitle => title.includes(targetTitle));
}

// 保存文章到文件
async function saveArticle(newspaperName, date, article, content, province, city = '其他') {
  try {
    const dateStr = date.toISOString().split('T')[0];
    const safeTitle = article.title.replace(/[/\\:*?"<>|]/g, '_');

    const dir = path.join(__dirname, 'articles', newspaperName, dateStr);
    await ensureDir(dir);

    const fileName = `${safeTitle}.json`;
    const filePath = path.join(dir, fileName);

    // 检查文章是否已存在
    if (CONFIG.skipExistingArticles) {
      const exists = await checkArticleExists(newspaperName, date, article.title, province);
      if (exists) {
        console.log(`跳过已存在的文章: ${article.title}`);
        return { filePath, skipped: true };
      }
    }

    const articleData = {
      title: article.title,
      url: article.url,
      content: content,
      contentType: 'html', // 标识内容类型为HTML
      crawlTime: new Date().toISOString(),
      date: dateStr,
      source: newspaperName,  // 添加source字段
      province: province,     // 添加province字段
      city: city              // 添加city字段
    };

    // 如果是人民日报，添加target字段
    if (newspaperName === '人民日报') {
      articleData.target = isTargetArticle(article.title);
    }

    await fs.writeFile(filePath, JSON.stringify(articleData, null, 2), 'utf8');
    console.log(`文章已保存: ${filePath}`);

    return { filePath, skipped: false };
  } catch (error) {
    console.error('保存文章失败:', error);
    return null;
  }
}

// 爬取单个版面
async function crawlPage(pageData, newspaperData, date, province) {
  console.log(`爬取版面: ${pageData.text} - ${pageData.url}`);

  // 检查是否启用代理
  const useProxy = newspaperData.proxy === true;
  if (useProxy) {
    console.log(`📡 ${newspaperData.name} 启用代理模式`);
  }

  try {
    const encoding = newspaperData.encoding || 'utf8';
    const html = await fetchWithProxy(pageData.url, encoding, useProxy);

    if (!newspaperData.titlePath || newspaperData.titlePath.includes('无法确定')) {
      console.log(`跳过 ${newspaperData.name} - 缺少titlePath配置`);
      return [];
    }

    const articles = extractArticleLinks(html, newspaperData.titlePath, pageData.url);
    console.log(`发现 ${articles.length} 篇文章`);

    // 过滤已存在的文章
    let filteredArticles = articles;
    if (CONFIG.skipExistingArticles) {
      const existingTitles = await getExistingArticleTitles(newspaperData.name, date, province);
      filteredArticles = articles.filter(article => {
        const safeTitle = article.title.replace(/[/\\:*?"<>|]/g, '_');
        const exists = existingTitles.has(safeTitle);
        if (exists) {
          console.log(`跳过已存在的文章: ${article.title}`);
        }
        return !exists;
      });
      console.log(`过滤后剩余 ${filteredArticles.length} 篇新文章`);
    }

    const results = [];

    // 并发爬取文章（限制并发数）
    const concurrency = CONFIG.articleConcurrency;
    for (let i = 0; i < filteredArticles.length; i += concurrency) {
      const batch = filteredArticles.slice(i, i + concurrency);

      const promises = batch.map(async (article) => {
        try {
          let content = '';

          if (newspaperData.contentPath && !newspaperData.contentPath.includes('无法确定')) {
            content = await extractArticleContent(article.url, newspaperData.contentPath, encoding, useProxy);
          }

          const saveResult = await saveArticle(newspaperData.name, date, article, content, province, newspaperData.city);
          return {
            article,
            content,
            filePath: saveResult?.filePath,
            skipped: saveResult?.skipped || false,
            success: true
          };
        } catch (error) {
          console.error(`爬取文章失败 ${article.title}:`, error);
          return { article, error: error.message, success: false };
        }
      });

      const batchResults = await Promise.all(promises);
      results.push(...batchResults);

      // 批次间暂停
      if (i + concurrency < filteredArticles.length) {
        await new Promise(resolve => setTimeout(resolve, CONFIG.batchDelay));
      }
    }

    return results;
  } catch (error) {
    console.error(`爬取版面失败 ${pageData.url}:`, error);
    return [];
  }
}

// 爬取单份报纸的单个日期
async function crawlNewspaperDate(newspaperData, urlMap, date, province) {
  console.log(`\n开始爬取: ${newspaperData.name} - ${date.toISOString().split('T')[0]}`);

  try {
    // 检查是否启用代理
    const useProxy = newspaperData.proxy === true;
    if (useProxy) {
      console.log(`📡 ${newspaperData.name} 启用代理模式`);
    }

    // 获取编码设置
    const encoding = newspaperData.encoding || 'utf8';
    console.log(`使用编码: ${encoding}`);

    // 获取模板URL
    let templateUrl = newspaperData.templateUrl;
    if (!templateUrl && urlMap[newspaperData.name]) {
      templateUrl = urlMap[newspaperData.name];
    }

    if (!templateUrl) {
      console.log(`跳过 ${newspaperData.name} - 缺少templateUrl`);
      return { newspaper: newspaperData.name, date, success: false, reason: '缺少templateUrl' };
    }

    // 格式化URL
    const url = formatDate(date, templateUrl);
    console.log(`生成的URL: ${url}`);

    // 检查URL是否可访问
    try {
      await fetchWithProxy(url, encoding, useProxy);
    } catch (error) {
      console.log(`跳过 ${newspaperData.name} ${date.toISOString().split('T')[0]} - URL无法访问: ${error.message}`);
      return { newspaper: newspaperData.name, date, success: false, reason: 'URL无法访问', url };
    }

    // 爬取所有版面
    const allResults = [];

    // 检查是否配置了 linkPath
    if (newspaperData.linkPath && !newspaperData.linkPath.includes('无法确定')) {
      // 有 linkPath 配置，走版面链接提取流程
      console.log(`使用 linkPath "${newspaperData.linkPath}" 提取版面链接`);

      // 使用 newspaper.url 构建版面URL
      let firstPageUrl = url;
      console.log(`使用newspaper.url构建版面URL: ${firstPageUrl}`);

      // 请求版面获取HTML
      let firstPageHtml;
      try {
        firstPageHtml = await fetchWithProxy(firstPageUrl, encoding, useProxy);
        console.log(`成功获取版面HTML: ${firstPageUrl}`);
      } catch (error) {
        console.log(`获取版面失败: ${firstPageUrl} - ${error.message}`);
        return { newspaper: newspaperData.name, date, success: false, reason: '获取版面失败', url: firstPageUrl };
      }

      // 使用 linkPath 提取版面链接
      const pageLinks = extractPageLinks(firstPageHtml, newspaperData.linkPath, url);
      console.log(`使用linkPath "${newspaperData.linkPath}" 提取到 ${pageLinks.length} 个版面链接`);

      if (pageLinks.length === 0) {
        console.log('未提取到版面链接，使用原有链接逻辑');
        if (newspaperData.links && newspaperData.links.length > 0) {
          const updatedLinks = newspaperData.links.map(link => {
            let updatedUrl = link.url;
            const newDateStr = date.toISOString().split('T')[0];
            updatedUrl = updatedUrl.replace(/\d{4}-\d{2}-\d{2}/g, newDateStr);
            updatedUrl = updatedUrl.replace(/\d{8}/g, formatDate(date, '${yyyymmdd}'));
            updatedUrl = updatedUrl.replace(/\d{6}\/\d{2}/g, formatDate(date, '${yyyymm}/${dd}'));
            return { ...link, url: updatedUrl };
          });

          // 并发爬取版面（限制并发数）
          const concurrency = CONFIG.pageConcurrency;
          for (let i = 0; i < updatedLinks.length; i += concurrency) {
            const batch = updatedLinks.slice(i, i + concurrency);
            const promises = batch.map(pageData => crawlPage(pageData, newspaperData, date, province));
            const batchResults = await Promise.all(promises);
            batchResults.forEach(result => allResults.push(...result));

            if (i + concurrency < updatedLinks.length) {
              await new Promise(resolve => setTimeout(resolve, CONFIG.batchDelay));
            }
          }
        }
      } else {
        // 并发爬取版面（限制并发数）
        const concurrency = CONFIG.pageConcurrency;
        for (let i = 0; i < pageLinks.length; i += concurrency) {
          const batch = pageLinks.slice(i, i + concurrency);
          const promises = batch.map(pageData => crawlPage(pageData, newspaperData, date, province));
          const batchResults = await Promise.all(promises);
          batchResults.forEach(result => allResults.push(...result));

          // 版面间暂停
          if (i + concurrency < pageLinks.length) {
            await new Promise(resolve => setTimeout(resolve, CONFIG.batchDelay));
          }
        }
      }
    } else {
      // 没有 linkPath 配置，直接在当前页面提取文章
      console.log('没有配置 linkPath，直接在当前页面提取文章');

      const pageData = {
        text: '主页面',
        url: url,
        href: ''
      };

      const results = await crawlPage(pageData, newspaperData, date, province);
      allResults.push(...results);
    }

    const successCount = allResults.filter(r => r.success).length;
    const totalCount = allResults.length;

    console.log(`${newspaperData.name} ${date.toISOString().split('T')[0]} 完成: ${successCount}/${totalCount} 篇文章`);

    return {
      newspaper: newspaperData.name,
      date,
      success: true,
      totalArticles: totalCount,
      successArticles: successCount,
      results: allResults
    };

  } catch (error) {
    console.error(`爬取 ${newspaperData.name} ${date.toISOString().split('T')[0]} 失败:`, error);
    return {
      newspaper: newspaperData.name,
      date,
      success: false,
      error: error.message
    };
  }
}

// 主函数
async function main() {
  try {
    console.log('开始报纸爬虫...');

    // 加载配置
    const { titleContentData, urlMap } = await loadConfig();

    // 过滤掉没有有效配置的报纸
    const validNewspapers = titleContentData.filter(newspaper => {
      const hasValidTitlePath = newspaper.titlePath && !newspaper.titlePath.includes('无法确定');
      const hasValidContentPath = newspaper.contentPath && !newspaper.contentPath.includes('无法确定');
      const hasTemplateUrl = newspaper.templateUrl || urlMap[newspaper.name];
      const hasValidLinkPath = newspaper.linkPath && !newspaper.linkPath.includes('无法确定');

      if (!hasValidTitlePath || !hasValidContentPath || !hasTemplateUrl) {
        console.log(`跳过 ${newspaper.name} - 缺少必要配置 (titlePath: ${!!hasValidTitlePath}, contentPath: ${!!hasValidContentPath}, templateUrl: ${!!hasTemplateUrl})`);
        return false;
      }

      // 记录 linkPath 配置情况
      if (hasValidLinkPath) {
        console.log(`✅ ${newspaper.name} - 配置了 linkPath: ${newspaper.linkPath}`);
      } else {
        console.log(`⚠️  ${newspaper.name} - 未配置 linkPath，将使用备用链接获取方式`);
      }

      return true;
    });

    console.log(`加载了 ${titleContentData.length} 份报纸配置，有效配置 ${validNewspapers.length} 份`);

    if (validNewspapers.length === 0) {
      console.log('没有有效的报纸配置，退出程序');
      return;
    }

    // 为每个报纸生成固定日期范围并过滤已存在目录
    const endDate = new Date(); // 结束日期为今天
    console.log(`\n🗓️  正在为每个报纸生成日期范围 (从2025-09-01开始，跳过已存在目录)...`);

    const newspaperDateMap = new Map();
    for (const newspaperData of validNewspapers) {
      const dates = await generateSmartDateRange(newspaperData, endDate);
      newspaperDateMap.set(newspaperData.name, dates);
    }

    // 计算总任务数
    const totalOriginalTasks = validNewspapers.reduce((sum, newspaper) => {
      return sum + newspaperDateMap.get(newspaper.name).length;
    }, 0);

    console.log(`\n📊 日期范围分析完成:`);
    console.log(`实际需要处理的任务数: ${totalOriginalTasks} (已跳过存在目录的日期)`);

    // 创建结果目录
    await ensureDir(path.join(__dirname, 'articles'));

    const allResults = [];
    let processedCount = 0;

    // 创建所有任务（已经通过智能日期范围过滤了）
    const allTasks = [];

    for (const newspaperData of validNewspapers) {
      const dates = newspaperDateMap.get(newspaperData.name);
      if (dates.length === 0) {
        console.log(`${newspaperData.name}: 没有需要处理的日期，跳过`);
        continue;
      }

      for (const date of dates) {
        const province = newspaperData.province || '其他';
        allTasks.push({ newspaperData, date, province });
      }
    }

    console.log(`实际需要处理 ${allTasks.length} 个任务`);
    console.log(`将使用 ${CONFIG.newspaperConcurrency} 个报纸并发，${CONFIG.dateConcurrency} 个日期并发`);

    // 并行处理任务
    const concurrency = CONFIG.newspaperConcurrency * CONFIG.dateConcurrency;
    for (let i = 0; i < allTasks.length; i += concurrency) {
      const batch = allTasks.slice(i, i + concurrency);

      const promises = batch.map(async ({ newspaperData, date, province }) => {
        try {
          processedCount++;
          console.log(`进度: ${processedCount}/${allTasks.length} (${(processedCount / allTasks.length * 100).toFixed(1)}%)`);
          console.log(`开始处理: ${newspaperData.name} - ${date.toISOString().split('T')[0]} (${province})`);

          const result = await crawlNewspaperDate(newspaperData, urlMap, date, province);
          return result;
        } catch (error) {
          console.error(`处理 ${newspaperData.name} ${date.toISOString().split('T')[0]} 时发生错误:`, error);
          return {
            newspaper: newspaperData.name,
            date,
            success: false,
            error: error.message
          };
        }
      });

      const batchResults = await Promise.all(promises);
      allResults.push(...batchResults);

      // 批次间暂停
      if (i + concurrency < allTasks.length) {
        console.log(`批次完成，暂停 ${CONFIG.newspaperDelay}ms 后继续下一批次...`);
        await new Promise(resolve => setTimeout(resolve, CONFIG.newspaperDelay));
      }
    }

    console.log(`\n爬取完成!`);
    console.log(`处理完成 ${allResults.length} 个任务`);

  } catch (error) {
    console.error('爬虫执行失败:', error);
    process.exit(1);
  }
}

// 运行爬虫
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(console.error);
}

export {
  loadConfig,
  fetchWithJina,
  fetchWithProxy,
  generateDateRange,
  generateSmartDateRange,
  getLatestDateFolder,
  formatDate,
  buildArticleUrl,
  buildPageUrl,
  resolveUrl,
  extractArticleLinks,
  extractPageLinks,
  extractArticleContent,
  crawlNewspaperDate,
  main,
  apiManager,
  checkArticleExists,
  checkDateFolderExists,
  getExistingArticleTitles,
  CONFIG
};

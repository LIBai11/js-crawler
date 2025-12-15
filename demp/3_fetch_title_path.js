import fs from 'fs';
import * as cheerio from 'cheerio';
import path from 'path';
import axios from 'axios';
import {fileURLToPath} from 'url';
import iconv from 'iconv-lite';
import ApiManager from './utils/apiManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 初始化 ApiManager
const apiManager = new ApiManager({
  // openai: {
  //   apiKey: 'c6b58699-3fd3-4497-9aee-ad18e920c24d',
  //   baseURL: "https://ark.cn-beijing.volces.com/api/v3",
  //   model: "doubao-seed-1-6-250615"
  // },
  request: {
    maxRetries: 1,
  }
});

/**
 * 调用 AI API 判断标题是否为新闻
 */
async function requestOpenaiApi(modelName, messages, temperature = 0.7, topP = 1, frequencyPenalty = 0, presencePenalty = 0) {
  try {
    const prompt = messages[0].content;
    const result = await apiManager.callOpenAI(prompt, modelName, {
      temperature: temperature
    });

    if (result.success) {
      return {gptOut: result.content, tokens: result.tokens.total};
    } else {
      console.error(`AI API 请求错误: ${result.error}`);
      // 启发式判断：检查是否为版面导航
      console.log(`  🔄 API 调用失败，使用启发式判断...`);

      // 从 messages 中提取输入文本进行启发式判断
      const inputText = messages[0].content;
      const listMatch = inputText.match(/\[(.*?)\]/);
      if (listMatch) {
        const textList = JSON.parse(`[${listMatch[1]}]`);
        const hasVersionPattern = textList.some(text =>
          /第\d+版[：:]/.test(text) || /\d+版[：:]/.test(text) ||
          text.includes('版：') || text.includes('版:')
        );

        if (hasVersionPattern) {
          return {gptOut: "网站普通链接###理由：启发式判断识别为版面导航", tokens: 0};
        }
      }

      return {gptOut: "时事新闻###理由：启发式判断默认结果", tokens: 0};
    }
  } catch (error) {
    console.error(`AI API 请求错误: ${error.message}`);
    // 启发式判断：检查是否为版面导航
    console.log(`  🔄 API 调用失败，使用启发式判断...`);

    // 从 messages 中提取输入文本进行启发式判断
    const inputText = messages[0].content;
    const listMatch = inputText.match(/\[(.*?)\]/);
    if (listMatch) {
      const textList = JSON.parse(`[${listMatch[1]}]`);
      const hasVersionPattern = textList.some(text =>
        /第\d+版[：:]/.test(text) || /\d+版[：:]/.test(text) ||
        text.includes('版：') || text.includes('版:')
      );

      if (hasVersionPattern) {
        return {gptOut: "网站普通链接###理由：启发式判断识别为版面导航", tokens: 0};
      }
    }

    return {gptOut: "时事新闻###理由：启发式判断默认结果", tokens: 0};
  }
}

/**
 * 逐一判断单个标题是否为新闻
 */
async function apiClassifySingleTitle(title) {
  const prompt = `
判断以下标题是否为"新闻或文章标题"：

新闻或文章标题特征：
- 包含具体的新闻事件、人物、地点、时间等信息
- 有明确的时效性和新闻价值
- 如：会议召开、政策发布、事件报道、人物活动、专题文章、评论文章等
- 通常是完整的句子或短语，表达具体内容
- 如："国务院召开重要会议"、"某地发生重大事件"、"专家解读政策影响"等

版面导航类标题特征：
- 版面标识：如"第01版：要闻"、"02版:要闻"、"第3版：社会"等
- 栏目分类：如"要闻"、"社会"、"经济"、"体育"、"娱乐"等
- 功能链接：如"上一篇"、"下一篇"、"返回首页"、"更多"等
- 导航元素：如"首页"、"关于我们"、"联系我们"、"广告"等
- 通常是简短的分类词或功能词，不表达具体内容

请直接回答：文章标题 或 版面导航

标题：${title}
判断：`;

  const messages = [{role: "user", content: prompt}];
  try {
    const result = await requestOpenaiApi("doubao-seed-1-6-250615", messages);
    if (result && result.gptOut) {
      const isNews = result.gptOut.includes('文章标题');
      return {isNews, response: result.gptOut.trim()};
    }
    return {isNews: false, response: '启发式判断：非新闻'};
  } catch (error) {
    // 启发式判断
    const hasVersionPattern = /第\d+版[：:]/.test(title) || /\d+版[：:]/.test(title) ||
      title.includes('版：') || title.includes('版:') ||
      title.includes('上一篇') || title.includes('下一篇') ||
      title.includes('要闻') || title.includes('社会') || title.includes('经济') ||
      title.includes('体育') || title.includes('娱乐') || title.includes('首页') ||
      title.includes('关于我们') || title.includes('联系我们') || title.includes('广告');
    return {isNews: !hasVersionPattern, response: '启发式判断'};
  }
}

/**
 * 生成完整的 CSS 选择器路径（从body开始）
 */
function getCssSelectorPath(element, $) {
  const path = [];
  let current = element;

  while (current && current.length > 0 && current[0].type === 'tag') {
    let selector = current[0].name;

    // 如果有id，检查是否为随机id
    if (current.attr('id')) {
      const id = current.attr('id');
      // 如果id包含两个或以上数字，认为是随机的，跳过id选择器
      const digitCount = (id.match(/\d/g) || []).length;
      if (digitCount >= 2) {
        // 跳过随机id，使用class或其他选择器
      } else {
        selector += `#${id}`;
        path.unshift(selector);
        break;
      }
    }

    // 如果有class，添加前几个class
    if (current.attr('class')) {
      const classes = current.attr('class').split(/\s+/).filter(cls => 
        cls && 
        !cls.startsWith('_') && 
        cls.length > 2 &&
        // 过滤掉包含两个或以上数字的class
        (cls.match(/\d/g) || []).length < 2
      );
      if (classes.length > 0) {
        selector += '.' + classes.slice(0, 2).join('.');
      }
    }

    path.unshift(selector);
    current = current.parent();

    // 如果到达body，停止
    if (current[0] && current[0].name === 'body') {
      path.unshift('body');
      break;
    }

    // 避免无限循环，最多追溯15层
    if (path.length >= 15) break;
  }

  return path.join(' > ');
}

/**
 * 检测和转换编码
 */
function detectAndConvertEncoding(buffer, contentType = '') {
  // 检查Content-Type中的charset
  const charsetMatch = contentType.match(/charset=([^;]+)/i);
  if (charsetMatch) {
    const charset = charsetMatch[1].toLowerCase();
    if (charset === 'gbk' || charset === 'gb2312') {
      return iconv.decode(buffer, 'gbk');
    }
    if (charset === 'utf-8') {
      return buffer.toString('utf8');
    }
  }

  // 尝试从HTML内容中检测编码
  const htmlString = buffer.toString('utf8');
  const metaCharsetMatch = htmlString.match(/<meta[^>]+charset=['"]*([^'">\s]+)/i);
  if (metaCharsetMatch) {
    const charset = metaCharsetMatch[1].toLowerCase();
    if (charset === 'gbk' || charset === 'gb2312') {
      return iconv.decode(buffer, 'gbk');
    }
    if (charset === 'utf-8') {
      return buffer.toString('utf8');
    }
  }

  // 检测是否包含中文乱码特征
  if (htmlString.includes('�') || /[\u00C0-\u00FF]{2,}/.test(htmlString)) {
    try {
      return iconv.decode(buffer, 'gbk');
    } catch (e) {
      return buffer.toString('utf8');
    }
  }

  return buffer.toString('utf8');
}

/**
 * 解析并拼接完整的URL
 */
function resolveUrl(href, baseUrl) {
  if (!href || !baseUrl) {
    return '';
  }

  try {
    if (href.match(/^https?:\/\//)) {
      return href;
    }

    const base = new URL(baseUrl);

    if (href.startsWith('//')) {
      return base.protocol + href;
    } else if (href.startsWith('/')) {
      return `${base.protocol}//${base.host}${href}`;
    } else if (href.startsWith('#')) {
      const currentUrl = baseUrl.split('#')[0];
      return currentUrl + href;
    } else if (href.startsWith('?')) {
      const currentUrl = baseUrl.split('?')[0].split('#')[0];
      return currentUrl + href;
    } else {
      const resolvedUrl = new URL(href, baseUrl);
      return resolvedUrl.href;
    }
  } catch (error) {
    console.error(`URL解析错误 - href: ${href}, baseUrl: ${baseUrl}, error: ${error.message}`);
    return '';
  }
}

/**
 * 检查href是否有效
 */
function isValidHref(href) {
  if (!href) return false;
  if (href.startsWith('javascript:')) return false;
  if (href === '#') return false;
  if (href.startsWith('mailto:')) return false;
  if (href.startsWith('tel:')) return false;
  return true;
}

/**
 * 使用 Jina AI 获取页面HTML内容
 */
async function fetchPageWithJina(url) {
  try {
    const result = await apiManager.callJina(url, {
      returnFormat: 'html',
      timeout: 30000
    });

    if (result.success) {
      // 处理编码
      const contentType = result.headers['content-type'] || '';
      const htmlContent = detectAndConvertEncoding(result.content, contentType);
      return htmlContent;
    } else {
      console.error(`  Jina AI 获取页面失败: ${url}, 错误: ${result.error}`);
      // 备用方案：直接使用 axios
      const res = await axios.get(url, {
        timeout: 15000,
        responseType: 'arraybuffer'
      });
      const contentType = res.headers['content-type'] || '';
      return detectAndConvertEncoding(res.data, contentType);
    }
  } catch (error) {
    console.error(`  Jina AI 获取页面失败: ${url}, 错误: ${error.message}`);
    return null;
  }
}

/**
 * 获取元素的完整CSS路径（从body开始到a标签的父元素）
 */
function getParentCssPath(element, $) {
  let current = element.parent(); // 从父元素开始
  const path = [];

  while (current && current.length > 0 && current[0].type === 'tag') {
    let selector = current[0].name;

    // 如果有id，检查是否为随机id
    if (current.attr('id')) {
      const id = current.attr('id');
      // 如果id包含两个或以上数字，认为是随机的，跳过id选择器
      const digitCount = (id.match(/\d/g) || []).length;
      if (digitCount >= 2) {
        // 跳过随机id，使用class或其他选择器
      } else {
        selector += `#${id}`;
        path.unshift(selector);
        break;
      }
    }

    // 如果有class，添加前几个class
    if (current.attr('class')) {
      const classes = current.attr('class').split(/\s+/).filter(cls => 
        cls && 
        !cls.startsWith('_') && 
        cls.length > 2 &&
        // 过滤掉包含两个或以上数字的class
        (cls.match(/\d/g) || []).length < 2
      );
      if (classes.length > 0) {
        selector += '.' + classes.slice(0, 2).join('.');
      }
    }

    path.unshift(selector);
    current = current.parent();

    // 如果到达body，停止
    if (current[0] && current[0].name === 'body') {
      path.unshift('body');
      break;
    }

    // 避免无限循环，最多追溯15层
    if (path.length >= 15) break;
  }

  return path.join(' > ');
}

/**
 * 分析多个链接页面，确定新闻标题的路径
 */
async function analyzeLinksForTitlePath(links, maxLinks = 5) {
  console.log(`  🔍 分析前${Math.min(maxLinks, links.length)}个链接以确定新闻标题路径...`);

  const allNewsTitles = []; // 收集所有新闻标题及其路径信息
  const linksToAnalyze = links.slice(0, maxLinks);

  // 遍历前几个链接
  for (let i = 0; i < linksToAnalyze.length; i++) {
    const link = linksToAnalyze[i];
    console.log(`    分析链接 ${i + 1}/${linksToAnalyze.length}: ${link.url}`);

    try {
      // 使用 Jina AI 获取页面HTML
      const htmlContent = await fetchPageWithJina(link.url);
      if (!htmlContent) {
        console.log(`      ⚠️  无法获取页面内容，跳过`);
        continue;
      }

      const $ = cheerio.load(htmlContent);
      const pageTitles = [];

      // 收集页面中所有a标签的标题
      $('a').each((index, element) => {
        const $element = $(element);
        const href = $element.attr('href');
        const title = $element.text().trim();

        if (isValidHref(href) && title && title.length > 5) { // 标题至少5个字符
          const parentPath = getParentCssPath($element, $);
          if (parentPath) {
            pageTitles.push({
              href: href,
              title: title,
              parentPath: parentPath,
              url: resolveUrl(href, link.url)
            });
          }
        }
      });

      console.log(`      发现 ${pageTitles.length} 个标题`);

      // 并发判断所有标题是否为新闻
      const titlePromises = pageTitles.map(async (titleObj, index) => {
        const classification = await apiClassifySingleTitle(titleObj.title);

        if (classification.isNews) {
          console.log(` ✅ 新闻标题：[${index + 1}/${pageTitles.length}] "${titleObj.title}(${link.url})"`);
          return {
            ...titleObj,
            isNews: true,
            classification: classification.response
          };
        } else {
          console.log(` ❌ 非新闻：[${index + 1}/${pageTitles.length}] "${titleObj.title}(${link.url})"`);
          return null;
        }
      });

      const titleResults = await Promise.all(titlePromises);
      const newsTitles = titleResults.filter(result => result !== null);

      console.log(`      识别出 ${newsTitles.length} 个新闻标题`);
      allNewsTitles.push(...newsTitles);

      // 链接间延时
      await new Promise(resolve => setTimeout(resolve, 3000));

    } catch (error) {
      console.error(`      分析链接失败: ${error.message}`);
      continue;
    }
  }

  if (allNewsTitles.length === 0) {
    console.log(`  ❌ 未找到任何新闻标题`);
    return null;
  }

  // 统计CSS路径频率
  const pathCounts = {};
  allNewsTitles.forEach(newsTitle => {
    const path = newsTitle.parentPath;
    if (!pathCounts[path]) {
      pathCounts[path] = {
        count: 0,
        titles: []
      };
    }
    pathCounts[path].count++;
    pathCounts[path].titles.push(newsTitle);
  });

  // 找到出现频率最高的路径
  const sortedPaths = Object.entries(pathCounts)
    .sort((a, b) => b[1].count - a[1].count);

  if (sortedPaths.length > 0) {
    const bestPath = sortedPaths[0];
    const pathString = bestPath[0];
    const pathInfo = bestPath[1];

    console.log(`  🎯 找到最佳新闻标题路径: ${pathString}`);
    console.log(`     出现频率: ${pathInfo.count}/${allNewsTitles.length} = ${((pathInfo.count / allNewsTitles.length) * 100).toFixed(1)}%`);

    // 显示路径统计
    console.log(`  📊 所有路径统计:`);
    sortedPaths.slice(0, 3).forEach(([path, info], index) => {
      console.log(`     [${index + 1}] ${path}: ${info.count}次 (${((info.count / allNewsTitles.length) * 100).toFixed(1)}%)`);
    });

    return {
      titlePath: pathString,
      frequency: pathInfo.count,
      totalNewsTitles: allNewsTitles.length,
      ratio: pathInfo.count / allNewsTitles.length,
      pathStats: sortedPaths.slice(0, 5).map(([path, info]) => ({
        path: path,
        count: info.count,
        ratio: info.count / allNewsTitles.length
      })),
      sampleTitles: pathInfo.titles.slice(0, 3)
    };
  }

  return null;
}

/**
 * 使用 Jina AI 获取页面HTML内容
 */

/**
 * 处理单个报纸 - 重新设计的版本
 */
async function processNewspaperLinks(newspaperData, newspaperIndex = 0) {
  console.log(`\n[${newspaperIndex + 1}] 处理报纸: ${newspaperData.newspaper} (${newspaperData.linksCount || newspaperData.links.length} 个链接)`);

  if (!newspaperData.links || !Array.isArray(newspaperData.links) || newspaperData.links.length === 0) {
    console.log(`  ⚠️  没有可用的链接`);
    return {
      ...newspaperData,
      titlePath: null,
      // titlePathAnalysis: "没有可用的链接",
      // validationResult: "failed"
    };
  }

  try {
    // 分析前5个链接，确定新闻标题路径
    console.log(`  🔍 分析前5个链接以确定新闻标题路径...`);
    const pathAnalysisResult = await analyzeLinksForTitlePath(newspaperData.links, 5);

    if (!pathAnalysisResult || !pathAnalysisResult.titlePath) {
      console.log(`  ❌ 无法确定新闻标题路径`);
      return {
        ...newspaperData,
        titlePath: null,
        // titlePathAnalysis: "未能识别有效的新闻标题路径",
        // validationResult: "failed"
      };
    }

    const titlePath = pathAnalysisResult.titlePath;
    const pathRatio = (pathAnalysisResult.ratio * 100).toFixed(1);

    console.log(`  ✅ 成功确定新闻标题路径!`);
    console.log(`     路径: ${titlePath}`);
    console.log(`     频率: ${pathAnalysisResult.frequency}/${pathAnalysisResult.totalNewsTitles} (${pathRatio}%)`);

    return {
      ...newspaperData,
      titlePath: titlePath,
      // titlePathAnalysis: `成功确定新闻标题路径，频率 ${pathRatio}% (${pathAnalysisResult.frequency}/${pathAnalysisResult.totalNewsTitles})`,
      // validationResult: "success",
      // pathAnalysisDetails: {
      //   frequency: pathAnalysisResult.frequency,
      //   totalNewsTitles: pathAnalysisResult.totalNewsTitles,
      //   ratio: pathAnalysisResult.ratio,
      //   pathStats: pathAnalysisResult.pathStats,
      //   sampleTitles: pathAnalysisResult.sampleTitles.map(t => ({
      //     title: t.title,
      //     href: t.href
      //   }))
      // }
    };

  } catch (error) {
    console.error(`  💥 处理报纸时出错: ${error.message}`);
    return {
      ...newspaperData,
      titlePath: null,
      titlePathAnalysis: `处理过程中出错: ${error.message}`,
      validationResult: "error"
    };
  }
}

/**
 * 保存处理结果的函数
 */
function saveResults(data, processedResults, outputPath, shouldSkipExisting = false) {
  let finalResults;
  const res = data.length ? data : data.results;
  if (shouldSkipExisting) {
    // 合并已有结果和新处理的结果
    const existingResults = res.filter(newspaper => newspaper.titlePath);
    finalResults = [...existingResults, ...processedResults];
  } else {
    finalResults = processedResults;
  }
  
  const outputData = data.results ? {
    ...data,
    results: finalResults,
  } : finalResults;
  fs.writeFileSync(outputPath, JSON.stringify(outputData, null, 2), 'utf8');
  console.log(`💾 已保存处理结果到: ${outputPath} (共 ${finalResults.length} 个报纸)`);
}

/**
 * 主处理函数 - 并发版本
 */
async function processTitles(
  inputFile = 'newspaper_links_ai_filtered.json',
  outputFile = 'newspaper_links_with_title_path.json',
  maxNewspapers = 5,
  concurrency = 3  // 并发数量
) {
  try {
    const inputPath = path.join(__dirname, inputFile);
    const outputPath = path.join(__dirname, outputFile);

    console.log(`读取文件: ${inputPath}`);

    if (!fs.existsSync(inputPath)) {
      console.error(`输入文件不存在: ${inputPath}`);
      return;
    }

    const rawData = fs.readFileSync(inputPath, 'utf8');
    const data = JSON.parse(rawData);

    // 检查是否需要跳过已有 titlePath 的报纸
    const shouldSkipExisting = inputFile === 'newspaper_links_with_title_path.json' || inputFile === 'newspaper_title_content_paths.json';
    
    let newspapersToProcess;
    const results = inputFile === 'newspaper_links_with_title_path.json' ? data.results : data;
    if (shouldSkipExisting) {
      // 过滤掉已经有 titlePath 的报纸
      const newspapersWithoutTitlePath = results.filter(newspaper => !newspaper.titlePath);
      newspapersToProcess = newspapersWithoutTitlePath.slice(0, maxNewspapers);
      
      const skippedCount = results.length - newspapersWithoutTitlePath.length;
      console.log(`📋 检测到 ${skippedCount} 个报纸已有 titlePath，将跳过`);
      console.log(`📋 剩余 ${newspapersWithoutTitlePath.length} 个报纸需要处理`);
    } else {
      newspapersToProcess = results.slice(0, maxNewspapers);
    }

    if (newspapersToProcess.length === 0) {
      console.log(`✅ 所有报纸都已处理完成，无需重复处理`);
      return;
    }

    console.log(`开始并发处理 ${Math.min(maxNewspapers, newspapersToProcess.length)} 个报纸...`);
    console.log(`并发数量: ${concurrency}`);
    console.log(`注意：分析前5个链接，使用 Jina AI 获取HTML，找到新闻标题的CSS路径`);

    // 保留已有的处理结果
    const processedResults = shouldSkipExisting ? 
      results.filter(newspaper => newspaper.titlePath) : [];

    // 分批并发处理
    for (let i = 0; i < newspapersToProcess.length; i += concurrency) {
      const batch = newspapersToProcess.slice(i, i + concurrency);
      console.log(`\n=== 处理第 ${Math.floor(i / concurrency) + 1} 批，共 ${batch.length} 个报纸 ===`);

      // 并发处理当前批次
      const batchPromises = batch.map(async (newspaper, index) => {
        const result = await processNewspaperLinks(newspaper, i + index);
        
        // 每个报纸处理完成后立即保存
        processedResults.push(result);
        saveResults(data, processedResults, outputPath, shouldSkipExisting);
        
        return result;
      });

      await Promise.all(batchPromises);

      // 批次间隔，避免过于频繁的请求
      if (i + concurrency < newspapersToProcess.length) {
        console.log('等待 5 秒后处理下一批...');
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    }

    // 生成最终统计
    const successfulValidations = processedResults.filter(r => r.validationResult === "success").length;
    const failedValidations = processedResults.filter(r => r.validationResult === "failed").length;
    const errorValidations = processedResults.filter(r => r.validationResult === "error").length;

    console.log('\n=== 处理完成 ===');
    console.log(`处理的报纸数量: ${processedResults.length}`);
    console.log(`成功验证的报纸: ${successfulValidations}`);
    console.log(`验证失败的报纸: ${failedValidations}`);
    console.log(`处理出错的报纸: ${errorValidations}`);
    console.log(`验证成功率: ${processedResults.length > 0 ? ((successfulValidations / processedResults.length) * 100).toFixed(2) + '%' : '0%'}`);
    console.log(`结果已保存到: ${outputPath}`);

  } catch (error) {
    console.error('处理过程中出错:', error);
  }
}

// 如果直接运行此文件，则执行主函数
if (import.meta.url === `file://${process.argv[1]}`) {
  // 可以通过命令行参数调整处理数量，默认处理所有报纸
  const maxNewspapers = parseInt(process.argv[2]) || Number.MAX_SAFE_INTEGER; // 默认处理所有
  const concurrency = parseInt(process.argv[3]) || 5;

  console.log(`将并发处理报纸，并发数量: ${concurrency}`);
  console.log(`处理数量限制: ${maxNewspapers === Number.MAX_SAFE_INTEGER ? '全部' : maxNewspapers}`);
  console.log(`注意：分析前5个链接，使用 Jina AI 获取HTML，找到新闻标题的CSS路径`);
  processTitles(
    'newspaper_title_content_paths.json',
    'newspaper_title_content_paths.json',
    maxNewspapers,
    concurrency
  );
}

export {analyzeLinksForTitlePath, fetchPageWithJina, processNewspaperLinks, processTitles};

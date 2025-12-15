import fs from 'fs';
import * as cheerio from 'cheerio';
import path from 'path';
import {fileURLToPath} from 'url';
import axios from 'axios';
import iconv from 'iconv-lite';
import ApiManager from './utils/apiManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 生成CSS选择器路径
function getSelector(element, $) {
  const path = [];
  let current = element;

  while (current && current.length > 0 && current[0].type === 'tag') {
    let selector = current[0].name;

    // 如果有id，优先使用id
    if (current.attr('id')) {
      selector += `#${current.attr('id')}`;
      path.unshift(selector);
      break;
    }

    // 如果有class，添加第一个class
    if (current.attr('class')) {
      const classes = current.attr('class').split(/\s+/);
      if (classes.length > 0 && classes[0]) {
        selector += `.${classes[0]}`;
      }
    }

    // 计算在同级元素中的位置
    const siblings = current.parent().children(current[0].name);
    if (siblings.length > 1) {
      const index = siblings.index(current) + 1;
      selector += `:nth-child(${index})`;
    }

    path.unshift(selector);
    current = current.parent();

    // 避免无限循环，最多追溯10层
    if (path.length >= 10) break;
  }

  return path.join(' > ');
}

// 检测和转换编码
function detectAndConvertEncoding(buffer, contentType = '') {
  // 检查Content-Type中的charset
  const charsetMatch = contentType.match(/charset=([^;]+)/i);
  if (charsetMatch) {
    const charset = charsetMatch[1].toLowerCase();
    if (charset === 'gbk' || charset === 'gb2312') {
      return iconv.decode(buffer, charset);
    }
    if (charset === 'utf-8') {
      return buffer.toString('utf8');
    }
  }

  // 尝试从HTML内容中检测编码
  const htmlString = buffer.toString('utf8');
  const metaCharsetMatch = htmlString.match(/<meta[^>]+charset=['"]*([^'">\s]+)/i);
  const $ = cheerio.load(htmlString);
  const metaContentType = $('meta[http-equiv="Content-Type"]').attr('content');
  if (metaContentType) {
    const metaCharsetMatch2 = metaContentType.match(/charset=([^;]+)/i);
    if (metaCharsetMatch2) {
      const charset = metaCharsetMatch2[1].toLowerCase();
      if (charset === 'gbk' || charset === 'gb2312') {
        return iconv.decode(buffer, charset);
      }
    }
  }
  if (metaCharsetMatch) {
    const charset = metaCharsetMatch[1].toLowerCase();
    if (charset === 'gbk' || charset === 'gb2312') {
      return iconv.decode(buffer, 'gbk');
    }
  }

  // 检测是否包含中文乱码特征
  if (htmlString.includes('�') || /[\u00C0-\u00FF]{2,}/.test(htmlString)) {
    try {
      return iconv.decode(buffer, 'gbk');
    } catch (e) {
      // 如果GBK解码失败，回退到UTF-8
      return buffer.toString('utf8');
    }
  }

  // 默认使用UTF-8
  return buffer.toString('utf8');
}

// 检查href是否有效
function isValidHref(href) {
  if (!href) return false;
  if (href.startsWith('javascript:')) return false;
  if (href === '#') return false;
  if (href.startsWith('mailto:')) return false;
  if (href.startsWith('tel:')) return false;
  return true;
}

// 检查文本内容是否包含数字
function hasNumbers(text) {
  if (!text) return false;
  return /\d+/.test(text.trim());
}

// 抓取单个网站的链接
async function crawlNewspaper(newspaper) {

  try {
    if (newspaper.links.length) {
      return {
        newspaper: newspaper.name || newspaper.newspaper,
        url: newspaper.url,
        templateUrl: newspaper.templateUrl || null,
        links: newspaper.links
      };
    }
    // 使用ApiManager调用Jina API
    const apiManager = new ApiManager({
      request: {
        maxRetries: 1
      },
    });
    let htmlContent;
    console.log(`正在抓取: ${newspaper.newspaper} - ${newspaper.url}`);
    let result;
    // const result = await apiManager.callJina(newspaper.url, {
    //   returnFormat: 'html',
    //   timeout: 30000
    // });

    if (!result?.success) {
      console.error(`Jina API调用失败: ${result?.error}`);
      // 直接访问试试
      const res = await axios.get(newspaper.url, {responseType: 'arraybuffer', timeout: 15000});
      const contentType = res.headers['content-type'] || '';
      if (newspaper.newspaper === '皖西日报') {
        console.log(111)
      }
      htmlContent = detectAndConvertEncoding(res.data, contentType);
    } else {
      htmlContent = result.content;
    }

    // 使用 Jina AI 返回的 HTML 内容
    // const htmlContent = result.content;

    const $ = cheerio.load(htmlContent);
    const links = [];

    $('a').each((index, element) => {
      const $element = $(element);
      const href = $element.attr('href');
      const text = $element.text().trim();
      if (isValidHref(href) && hasNumbers(text)) {
        const selector = getSelector($element, $);
        links.push({
          href: href,
          text: text,
          selector: selector
        });
      }
    });
    console.log(`完成: ${newspaper.name || newspaper.newspaper} - 找到 ${links.length} 个符合条件的链接`);


    return {
      newspaper: newspaper.name || newspaper.newspaper,
      url: newspaper.url,
      templateUrl: newspaper.templateUrl || null,
      links: links
    };

  } catch (error) {
    console.error(`抓取 ${newspaper.name || newspaper.newspaper} 时出错:`, error.message);
    return {
      newspaper: newspaper.name || newspaper.newspaper,
      url: newspaper.url,
      templateUrl: newspaper.templateUrl || null,
      linksCount: 0,
      links: []
    };
  }
}

// 主函数
async function main() {
  try {
    // 读取报纸URL文件
    const newspaperUrlsPath = path.join(__dirname, 'newspaper_urls.json');
    const linkPath = path.join(__dirname, 'newspaper_links_result.json');
    let newspaperUrls;
    newspaperUrls = JSON.parse(fs.readFileSync(newspaperUrlsPath, 'utf8'));
    if (fs.existsSync(linkPath)) {
      newspaperUrls = JSON.parse(fs.readFileSync(linkPath, 'utf-8')).results;
    }
    console.log(`找到 ${newspaperUrls.length} 个报纸网站`);

    const results = [];

    // 逐个抓取（避免并发过多被拒绝）
    for (let i = 0; i < newspaperUrls.length; i++) {
      const newspaper = newspaperUrls[i];
      const result = await crawlNewspaper(newspaper);
      results.push(result);
      // console.log(`完成 ${i + 1}/${newspaperUrls.length}: ${newspaper.name || newspaper.newspaper} - 找到 ${result.linksCount || result.links?.length} 个符合条件的链接`);

      // 每次请求间隔1秒，避免被限制
      if (i < newspaperUrls.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 10));
      }
    }

    // 生成结果文件
    const outputPath = path.join(__dirname, 'newspaper_links_result.json');
    const output = {
      crawlTime: new Date().toISOString(),
      totalNewspapers: newspaperUrls.length,
      successfulCrawls: results.filter(r => !r.error).length,
      totalLinks: results.reduce((sum, r) => sum + r.linksCount, 0),
      results: results
    };

    fs.writeFileSync(outputPath, JSON.stringify(output, null, 2), 'utf8');

    console.log('\n=== 抓取完成 ===');
    console.log(`总共处理: ${output.totalNewspapers} 个报纸网站`);
    console.log(`成功抓取: ${output.successfulCrawls} 个网站`);
    console.log(`结果已保存到: ${outputPath}`);

    // 显示前几个成功的示例
    // const successResults = results.filter(r => !r.error && r.linksCount > 0);
    // if (successResults.length > 0) {
    //     console.log('\n=== 示例结果 ===');
    //     successResults.slice(0, 3).forEach(result => {
    //         console.log(`\n${result.newspaper}:`);
    //         result.links.slice(0, 3).forEach(link => {
    //             // console.log(`  - 文本: "${link.text}"`);
    //             // console.log(`    链接: ${link.href}`);
    //             // console.log(`    选择器: ${link.selector}`);
    //         });
    //         if (result.links.length > 3) {
    //             // console.log(`  ... 还有 ${result.links.length - 3} 个链接`);
    //         }
    //     });
    // }

  } catch (error) {
    console.error('程序执行出错:', error);
  }
}

// 运行程序
main();

export {crawlNewspaper, isValidHref, hasNumbers};

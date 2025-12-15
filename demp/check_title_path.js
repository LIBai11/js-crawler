import fs from 'fs';
import path from 'path';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 延迟函数
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// 获取页面HTML内容
async function fetchHTML(url, maxRetries = 3) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      console.log(`正在获取: ${url}`);
      const response = await axios.get(url, {
        timeout: 10000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }
      });
      return response.data;
    } catch (error) {
      console.log(`第 ${i + 1} 次尝试失败: ${error.message}`);
      if (i === maxRetries - 1) {
        throw error;
      }
      await delay(1000 * (i + 1)); // 递增延迟
    }
  }
}

// 检查titlePath元素数量
function checkTitlePathElements(html, titlePath) {
  try {
    const $ = cheerio.load(html);
    const elements = $(titlePath);
    // 检查 a 标签
    const as = [];
    elements.each((index, element) => {
      // 先判断自身是不是 a 标签，如果不是，获取里面的 a 标签
      if ($(element).prop('tagName') !== 'a') {
        const a = $(element).find('a');
        const href = a.attr('href');
        const text = a.text().trim();
        as.push({ href, text });
      } else {
        const href = $(element).attr('href');
        const text = $(element).text().trim();
        as.push({ href, text });
      }
    });
    return as.length;
  } catch (error) {
    console.error(`解析titlePath失败: ${error.message}`);
    return -1; // 返回-1表示解析失败
  }
}

// 检查linkPath下的a标签数量
function checkLinkPathElements(html, linkPath) {
  try {
    const $ = cheerio.load(html);
    const elements = $(linkPath);
    const as = [];
    
    elements.each((index, element) => {
      // 先判断自身是不是 a 标签，如果不是，获取里面的 a 标签
      if ($(element).prop('tagName') !== 'a') {
        const aElements = $(element).find('a');
        aElements.each((aIndex, aElement) => {
          const href = $(aElement).attr('href');
          const text = $(aElement).text().trim();
          as.push({ href, text });
        });
      } else {
        const href = $(element).attr('href');
        const text = $(element).text().trim();
        as.push({ href, text });
      }
    });
    
    return as.length;
  } catch (error) {
    console.error(`解析linkPath失败: ${error.message}`);
    return -1; // 返回-1表示解析失败
  }
}

// 主函数
async function checkTitlePaths() {
  try {
    // 读取配置文件
    const configPath = path.join(__dirname, 'newspaper_title_content_paths.json');
    const configData = JSON.parse(fs.readFileSync(configPath, 'utf8'));

    console.log(`📋 总共有 ${configData.length} 个报纸需要检查`);

    const singleElementNewspapers = [];
    const multipleElementNewspapers = [];
    const errorNewspapers = [];
    const linkPathResults = [];

    // 并行处理配置
    const concurrency = 20; // 同时处理20个报纸
    const batches = [];

    // 分批处理
    for (let i = 0; i < configData.length; i += concurrency) {
      batches.push(configData.slice(i, i + concurrency));
    }

    console.log(`🚀 将分 ${batches.length} 批并行处理，每批 ${concurrency} 个报纸`);

    let processedCount = 0;

    for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
      const batch = batches[batchIndex];
      console.log(`\n📦 处理第 ${batchIndex + 1}/${batches.length} 批 (${batch.length} 个报纸)`);

      // 并行处理当前批次
      const batchPromises = batch.map(async (newspaper) => {
        if (!newspaper.titlePath || !newspaper.links || newspaper.links.length === 0) {
          return { type: 'skipped', name: newspaper.name, reason: '缺少titlePath或链接' };
        }

        console.log(`🔍 开始检查: ${newspaper.name}`);

        let titleElementCounts = [];
        let linkElementCounts = [];
        let hasError = false;

        // 检查前3个链接
        const linksToCheck = newspaper.links.slice(0, Math.min(3, newspaper.links.length));

        for (let i = 0; i < linksToCheck.length; i++) {
          const link = linksToCheck[i];
          try {
            const html = await fetchHTML(link.url);
            
            // 检查 titlePath
            const titleCount = checkTitlePathElements(html, newspaper.titlePath);
            if (titleCount === -1) {
              hasError = true;
              break;
            }
            titleElementCounts.push(titleCount);

            // 检查 linkPath（如果存在）
            if (newspaper.linkPath) {
              const linkCount = checkLinkPathElements(html, newspaper.linkPath);
              if (linkCount === -1) {
                console.log(`⚠️  ${newspaper.name}: linkPath解析失败`);
              } else {
                linkElementCounts.push(linkCount);
              }
            }

            // 延迟避免请求过快
            await delay(200);

          } catch (error) {
            hasError = true;
            break;
          }
        }

        if (hasError) {
          return {
            type: 'error',
            name: newspaper.name,
            titlePath: newspaper.titlePath,
            linkPath: newspaper.linkPath,
            error: '请求或解析失败'
          };
        } else {
          const titleAvgCount = titleElementCounts.reduce((a, b) => a + b, 0) / titleElementCounts.length;
          const titleMaxCount = Math.max(...titleElementCounts);
          const titleMinCount = Math.min(...titleElementCounts);

          console.log(`✅ ${newspaper.name}: titlePath元素数量 [${titleElementCounts.join(', ')}] (平均: ${titleAvgCount.toFixed(1)})`);

          // 记录 linkPath 结果（只记录只有一个a标签的情况）
          if (newspaper.linkPath && linkElementCounts.length > 0) {
            const linkAvgCount = linkElementCounts.reduce((a, b) => a + b, 0) / linkElementCounts.length;
            const linkMaxCount = Math.max(...linkElementCounts);
            
            console.log(`🔗 ${newspaper.name}: linkPath元素数量 [${linkElementCounts.join(', ')}] (平均: ${linkAvgCount.toFixed(1)})`);
            
            // 只记录最大元素数量为1的情况
            if (linkMaxCount === 1 || !linkMaxCount) {
              linkPathResults.push({
                name: newspaper.name,
                linkPath: newspaper.linkPath,
                elementCounts: linkElementCounts,
                avgCount: linkAvgCount,
                url: newspaper.url
              });
            }
          }

          if (titleMaxCount === 1) {
            return {
              type: 'single',
              name: newspaper.name,
              titlePath: newspaper.titlePath,
              linkPath: newspaper.linkPath,
              elementCounts: titleElementCounts,
              url: newspaper.url,
              avgCount: titleAvgCount
            };
          } else {
            return {
              type: 'multiple',
              name: newspaper.name,
              titlePath: newspaper.titlePath,
              linkPath: newspaper.linkPath,
              elementCounts: titleElementCounts,
              avgCount: titleAvgCount
            };
          }
        }
      });

      // 等待当前批次完成
      const batchResults = await Promise.allSettled(batchPromises);

      // 处理批次结果
      batchResults.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          const item = result.value;
          processedCount++;

          if (item.type === 'skipped') {
            console.log(`[${processedCount}/${configData.length}] ⚠️  跳过 ${item.name}: ${item.reason}`);
          } else if (item.type === 'error') {
            errorNewspapers.push(item);
            console.log(`[${processedCount}/${configData.length}] ❌ ${item.name}: 检查失败`);
          } else if (item.type === 'single') {
            singleElementNewspapers.push(item);
            console.log(`[${processedCount}/${configData.length}] ✅ ${item.name}: 单元素报纸`);
          } else if (item.type === 'multiple') {
            multipleElementNewspapers.push(item);
            console.log(`[${processedCount}/${configData.length}] ℹ️  ${item.name}: 多元素报纸`);
          }
        } else {
          const newspaper = batch[index];
          processedCount++;
          errorNewspapers.push({
            name: newspaper.name,
            titlePath: newspaper.titlePath,
            linkPath: newspaper.linkPath,
            error: `Promise rejected: ${result.reason?.message || '未知错误'}`
          });
          console.log(`[${processedCount}/${configData.length}] ❌ ${newspaper.name}: Promise rejected`);
        }
      });

      // 批次间延迟
      if (batchIndex < batches.length - 1) {
        console.log(`⏳ 等待 ${1} 秒后处理下一批...`);
        await delay(1000);
      }
    }

    // 生成报告
    console.log('\n' + '='.repeat(80));
    console.log('📊 检查结果统计');
    console.log('='.repeat(80));

    console.log(`\n🎯 单元素报纸 (${singleElementNewspapers.length} 个):`);
    singleElementNewspapers.forEach((item, index) => {
      console.log(`${index + 1}. ${item.name}`);
      console.log(`   titlePath: ${item.titlePath}`);
      if (item.linkPath) {
        console.log(`   linkPath: ${item.linkPath}`);
      }
      console.log(`   元素数量: [${item.elementCounts.join(', ')}]`);
      console.log('');
    });

    // console.log(`\n📝 多元素报纸 (${multipleElementNewspapers.length} 个):`);
    // multipleElementNewspapers.forEach((item, index) => {
    //   console.log(`${index + 1}. ${item.name}`);
    //   console.log(`   titlePath: ${item.titlePath}`);
    //   if (item.linkPath) {
    //     console.log(`   linkPath: ${item.linkPath}`);
    //   }
    //   console.log(`   元素数量: [${item.elementCounts.join(', ')}] (平均: ${item.avgCount.toFixed(1)})`);
    //   console.log('');
    // });

    // 显示 linkPath 检查结果（只显示单元素情况）
    if (linkPathResults.length > 0) {
      console.log(`\n🔗 linkPath单元素检查结果 (${linkPathResults.length} 个):`);
      linkPathResults.forEach((item, index) => {
        console.log(`${index + 1}. ${item.name}`);
        console.log(`   linkPath: ${item.linkPath}`);
        console.log(`   元素数量: [${item.elementCounts.join(', ')}] (平均: ${item.avgCount.toFixed(1)})`);
        console.log('');
      });
    }

    if (errorNewspapers.length > 0) {
      console.log(`\n❌ 检查失败的报纸 (${errorNewspapers.length} 个):`);
      errorNewspapers.forEach((item, index) => {
        console.log(`${index + 1}. ${item.name} - ${item.error}`);
      });
    }

    // 保存结果到文件
    const result = {
      summary: {
        total: configData.length,
        singleElement: singleElementNewspapers.length,
        multipleElement: multipleElementNewspapers.length,
        errors: errorNewspapers.length,
        linkPathChecked: linkPathResults.length,
        // checkTime: new Date().toISOString()
      },
      singleElementNewspapers,
      //   multipleElementNewspapers,
      errorNewspapers,
      linkPathResults
    };

    const outputPath = path.join(__dirname, 'title_path_check_result.json');
    fs.writeFileSync(outputPath, JSON.stringify(result, null, 2));
    console.log(`\n💾 结果已保存到: ${outputPath}`);

  } catch (error) {
    console.error('检查过程出错:', error);
  }
}

// 运行检查
if (import.meta.url === `file://${process.argv[1]}`) {
  checkTitlePaths().catch(console.error);
}

export { checkTitlePaths, checkTitlePathElements, checkLinkPathElements };

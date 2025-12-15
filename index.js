#!/usr/bin/env node

/**
 * 新闻爬虫主程序 - JavaScript版本
 * 支持多个新闻网站的统一爬取
 */

import { NewspaperCrawler } from './NewspaperCrawler.js';
import { getAvailableNewspapers } from './config.js';
import { DateUtils } from './date-utils.js';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * 加载报纸详细配置信息
 */
async function loadNewspaperDetailConfig() {
    try {
        const configPath = path.join(__dirname, 'demp', 'newspaper_title_content_paths.json');
        const configData = await fs.readFile(configPath, 'utf-8');
        const configs = JSON.parse(configData);

        // 创建报纸名称到配置的映射
        const configMap = {};
        configs.forEach(config => {
            configMap[config.name] = {
                province: config.province || '其他',
                city: config.city || '其他'
            };
        });

        return configMap;
    } catch (error) {
        console.error('加载报纸详细配置失败:', error.message);
        return {};
    }
}

/**
 * 创建目录（如果不存在）
 */
async function ensureDir(dirPath) {
    try {
        await fs.access(dirPath);
    } catch {
        await fs.mkdir(dirPath, { recursive: true });
    }
}

/**
 * 创建安全的文件名，移除特殊字符
 */
function createSafeFileName(title, maxLength = 100) {
    if (!title || title.trim().length === 0) {
        return '无标题';
    }

    // 移除或替换特殊字符
    let safeName = title.trim()
        .replace(/[<>:"/\\|?*]/g, '_')  // 替换文件系统不支持的字符
        .replace(/\s+/g, '_')           // 空格替换为下划线
        .replace(/_{2,}/g, '_')         // 多个下划线合并为一个
        .replace(/^_+|_+$/g, '');       // 移除开头和结尾的下划线

    // 限制文件名长度
    if (safeName.length > maxLength) {
        safeName = safeName.substring(0, maxLength);
    }

    return safeName || '无标题';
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

/**
 * 保存文章内容到JSON文件
 */
async function saveArticle(newspaperName, year, month, day, articleUrl, content, title, pageIndex, articleIndex, province = '其他', city = '其他') {
    if (!content || content.trim().length === 0) {
        return;
    }

    // 创建目录结构
    const baseDir = path.join('./', 'demp', 'articles', newspaperName, `${year}-${month}-${day}`);
    await ensureDir(baseDir);

    // 使用标题作为文件名
    const safeTitle = createSafeFileName(title);
    const fileName = `${safeTitle}.json`;

    const filePath = path.join(baseDir, fileName);

    // 创建JSON数据结构
    const articleData = {
        title: title || `${newspaperName}-${year}-${month}-${day}-${pageIndex}-${articleIndex}`,
        url: articleUrl,
        content: content.trim(),
        contentType: 'html',
        crawlTime: new Date().toISOString(),
        date: `${year}-${month}-${day}`,
        source: newspaperName,  // 添加source字段
        province: province,     // 添加province字段
        city: city              // 添加city字段
    };

    // 如果是人民日报，添加target字段
    if (newspaperName === '人民日报') {
        articleData.target = isTargetArticle(title);
    }

    try {
        await fs.writeFile(filePath, JSON.stringify(articleData, null, 2), 'utf-8');
        console.log(`  💾 已保存: ${filePath}`);
    } catch (error) {
        console.log(`  ❌ 保存失败: ${filePath}, 错误: ${error.message}`);
    }
}

/**
 * 生成日期范围
 */
function generateDateRange(startDate, endDate) {
    const dates = [];
    const current = new Date(startDate);
    const end = new Date(endDate);

    while (current <= end) {
        const year = current.getFullYear();
        const month = String(current.getMonth() + 1).padStart(2, '0');
        const day = String(current.getDate()).padStart(2, '0');
        dates.push({ year, month, day, dateStr: `${year}-${month}-${day}` });
        current.setDate(current.getDate() + 1);
    }

    return dates;
}

/**
 * 检查报纸某日是否已存在目录
 */
async function checkDateDirectoryExists(newspaperName, dateStr) {
    try {
        const dir = path.join('./', 'demp', 'articles', newspaperName, dateStr);
        await fs.access(dir);
        return true;
    } catch {
        return false;
    }
}

/**
 * 批量并行处理任务，限制并发数
 */
async function processInBatches(tasks, batchSize) {
    const results = [];

    for (let i = 0; i < tasks.length; i += batchSize) {
        const batch = tasks.slice(i, i + batchSize);
        console.log(`🔄 处理批次 ${Math.floor(i / batchSize) + 1}/${Math.ceil(tasks.length / batchSize)} (${batch.length} 个任务)`);

        // 并行执行当前批次的任务
        const batchResults = await Promise.all(
            batch.map(async (task, index) => {
                try {
                    // 添加随机延迟避免同时启动
                    await new Promise(resolve => setTimeout(resolve, index * 50));
                    return await task();
                } catch (error) {
                    console.log(`❌ 批次任务失败: ${error.message}`);
                    return { success: false, pages: 0, articles: 0, skipped: false };
                }
            })
        );

        results.push(...batchResults);

        // 批次间添加短暂延迟
        if (i + batchSize < tasks.length) {
            await new Promise(resolve => setTimeout(resolve, 200));
        }
    }

    return results;
}

/**
 * 并行爬取所有报纸的日期范围 - 从固定日期开始
 */
async function crawlAllNewspapersDateRange() {
    // 固定从2025-11-01开始到今天
    const startDate = new Date('2025-11-01');
    const endDate = new Date();
    const allDates = generateDateRange(startDate, endDate);
    const newspapers = getAvailableNewspapers();

    console.log(`📰 报纸数量: ${newspapers.length} 个`);
    console.log(`📅 固定日期范围: 2025-11-01 到 ${endDate.toISOString().split('T')[0]}`);
    console.log(`📊 原始任务数: ${newspapers.length * allDates.length} 个`);
    console.log(`� 启用并行处理模式，最大并发数: 5`);
    console.log(`✨ 跳过模式: 如果报纸某天目录已存在则跳过\n`);

    let totalSuccess = 0;
    let totalSkipped = 0;
    let totalFailed = 0;
    let totalPages = 0;
    let totalArticles = 0;

    for (let dateIndex = 0; dateIndex < allDates.length; dateIndex++) {
        const { year, month, day, dateStr } = allDates[dateIndex];

        console.log(`\n📅 处理日期 ${dateIndex + 1}/${allDates.length}: ${dateStr}`);
        console.log("=".repeat(50));

        // 创建当天的有效任务（过滤掉已存在目录的报纸）
        const dayTasks = [];
        let skippedForDay = 0;

        for (const name of newspapers) {
            const directoryExists = await checkDateDirectoryExists(name, dateStr);
            if (directoryExists) {
                console.log(`📁 跳过 ${name} ${dateStr} - 目录已存在`);
                skippedForDay++;
                totalSkipped++;
            } else {
                dayTasks.push(() => crawlNewspaper(name, year, month, day));
            }
        }

        console.log(`📋 ${dateStr}: ${dayTasks.length} 个新任务, ${skippedForDay} 个跳过`);

        if (dayTasks.length === 0) {
            console.log(`⚠️  ${dateStr}: 所有报纸目录都已存在，跳过整天`);
            continue;
        }

        // 并行处理当天的任务，限制并发数为5
        const results = await processInBatches(dayTasks, 20);

        let daySuccess = 0;
        let daySkipped = 0;
        let dayFailed = 0;
        let dayPages = 0;
        let dayArticles = 0;

        results.forEach(result => {
            if (result.success) {
                totalSuccess++;
                daySuccess++;
                totalPages += result.pages;
                totalArticles += result.articles;
                dayPages += result.pages;
                dayArticles += result.articles;
            } else if (result.skipped) {
                // 这里不再计算跳过，因为跳过已在上面处理过
                dayFailed++;
                totalFailed++;
            } else {
                totalFailed++;
                dayFailed++;
            }
        });

        console.log(`\n📊 ${dateStr} 统计: ${daySuccess} 成功, ${skippedForDay} 跳过, ${dayFailed} 失败 | ${dayPages} 版面, ${dayArticles} 文章`);
    }

    console.log("\n" + "=".repeat(60));
    console.log("🎊 全部任务完成!");
    console.log(`📊 总统计: ${totalSuccess} 个任务成功, ${totalSkipped} 个任务跳过, ${totalFailed} 个任务失败`);
    console.log(`📊 总内容: ${totalPages} 个版面, ${totalArticles} 篇文章`);
    console.log(`📅 处理日期: ${allDates.length} 天 (2025-09-01 到 ${endDate.toISOString().split('T')[0]})`);
    console.log(`📰 处理报纸: ${newspapers.length} 个`);
}

/**
 * 并行爬取单个报纸的日期范围 - 从固定日期开始
 */
async function crawlNewspaperDateRange(newspaperName) {
    // 固定从2025-09-01开始到今天
    const startDate = new Date('2025-11-01');
    const endDate = new Date();
    const allDates = generateDateRange(startDate, endDate);

    // 检查报纸是否支持
    const newspapers = getAvailableNewspapers();
    if (!newspapers.includes(newspaperName)) {
        console.log(`❌ 不支持的报纸: ${newspaperName}`);
        console.log("支持的报纸:");
        newspapers.forEach(name => console.log(`  - ${name}`));
        return;
    }

    // 过滤掉已存在目录的日期
    const validDates = [];
    let skippedCount = 0;

    for (const date of allDates) {
        const directoryExists = await checkDateDirectoryExists(newspaperName, date.dateStr);
        if (directoryExists) {
            console.log(`📁 跳过 ${newspaperName} ${date.dateStr} - 目录已存在`);
            skippedCount++;
        } else {
            validDates.push(date);
        }
    }

    console.log(`📰 报纸: ${newspaperName}`);
    console.log(`📅 固定日期范围: 2025-09-01 到 ${endDate.toISOString().split('T')[0]}`);
    console.log(`📊 原始日期数: ${allDates.length} 天, 跳过: ${skippedCount} 天, 需处理: ${validDates.length} 天`);
    console.log(`🚀 启用并行处理模式，最大并发数: 3\n`);

    if (validDates.length === 0) {
        console.log(`⚠️  所有日期目录都已存在，无需处理`);
        return;
    }

    // 并行处理所有日期，限制并发数为3
    const results = await processInBatches(
        validDates.map(({ year, month, day }) => () => crawlNewspaper(newspaperName, year, month, day)),
        10
    );

    let totalSuccess = 0;
    let totalFailed = 0;
    let totalPages = 0;
    let totalArticles = 0;

    results.forEach((result, index) => {
        const { dateStr } = validDates[index];

        if (result.success) {
            totalSuccess++;
            totalPages += result.pages;
            totalArticles += result.articles;
            console.log(`✅ ${dateStr}: ${result.pages} 版面, ${result.articles} 文章`);
        } else if (result.skipped) {
            // 跳过的已经在上面处理过了
            console.log(`⚠️  ${dateStr}: 跳过`);
        } else {
            totalFailed++;
            console.log(`❌ ${dateStr}: 失败`);
        }
    });

    console.log("\n" + "=".repeat(60));
    console.log("🎊 全部任务完成!");
    console.log(`📊 总统计: ${totalSuccess} 个任务成功, ${skippedCount} 个任务跳过, ${totalFailed} 个任务失败`);
    console.log(`📊 总内容: ${totalPages} 个版面, ${totalArticles} 篇文章`);
    console.log(`📅 处理日期: ${validDates.length} 天 (2025-09-01 到 ${endDate.toISOString().split('T')[0]})`);
    console.log(`📰 处理报纸: ${newspaperName}`);
}

/**
 * 爬取单个报纸的指定日期内容
 */
async function crawlNewspaper(newspaperName, year, month, day) {
    console.log(`\n📰 开始爬取 ${newspaperName} ${year}-${month}-${day}`);

    try {
        const crawler = new NewspaperCrawler(newspaperName);

        // 获取版面列表
        console.log("  📋 获取版面列表...");

        const pageList = await crawler.getPageList(year, month, day);

        if (!pageList || pageList.length === 0) {
            console.log(`  ⚠️  ${newspaperName} 当天没有版面，跳过该报纸`);
            return { success: false, pages: 0, articles: 0, skipped: true };
        }

        console.log(`  ✅ 找到 ${pageList.length} 个版面`);

        let totalArticles = 0;

        // 遍历每个版面
        for (let i = 0; i < pageList.length; i++) {
            const pageUrl = pageList[i];
            console.log(`  📄 处理版面 ${i + 1}/${pageList.length}: ${pageUrl}`);

            try {
                // 获取文章列表
                const titleList = await crawler.getTitleList(year, month, day, pageUrl);

                if (!titleList || titleList.length === 0) {
                    console.log(`    ⚠️  版面 ${i + 1} 未找到文章`);
                    continue;
                }

                console.log(`    📝 找到 ${titleList.length} 篇文章`);

                // 遍历每篇文章
                for (let j = 0; j < titleList.length; j++) {
                    const articleItem = titleList[j];
                    const articleUrl = typeof articleItem === 'string' ? articleItem : articleItem.url;
                    const articleTitle = typeof articleItem === 'string' ? null : articleItem.title;

                    console.log(`    📖 处理文章 ${j + 1}/${titleList.length}`);

                    try {
                        // 获取文章内容
                        const content = await crawler.getContentByUrl(articleUrl);
                        if (content && content.trim().length > 0) {
                            // 使用从titleList中获取的真实标题，或使用默认标题
                            let title = articleTitle || '无标题';
                            if (!title || title.trim() === '') {
                                title = `文章_${year}${month}${day}_${String(i + 1).padStart(2, '0')}_${String(j + 1).padStart(2, '0')}`;
                            }

                            await saveArticle(newspaperName, year, month, day, articleUrl, content, title, i, j);
                            totalArticles++;
                        } else {
                            console.log(`    ⚠️  文章内容为空: ${articleUrl}`);
                        }

                        // 添加延迟避免过于频繁的请求
                        await new Promise(resolve => setTimeout(resolve, 100));

                    } catch (error) {
                        console.log(`    ❌ 处理文章失败: ${error.message}`);
                    }
                }

            } catch (error) {
                console.log(`  ❌ 处理版面失败: ${error.message}`);
            }
        }

        console.log(`  🎉 ${newspaperName} 爬取完成: ${pageList.length} 个版面, ${totalArticles} 篇文章`);
        return { success: true, pages: pageList.length, articles: totalArticles };

    } catch (error) {
        console.log(`  ❌ ${newspaperName} 爬取失败: ${error.message}`);
        return { success: false, pages: 0, articles: 0, skipped: false };
    }
}

/**
 * 显示帮助信息
 */
function showHelp() {
    console.log("📰 新闻爬虫 - JavaScript版本 (固定起始日期版)");
    console.log("");
    console.log("用法:");
    console.log("  node index.js                    # 默认模式：从2025-09-01开始爬取所有报纸");
    console.log("  node index.js <报纸名称> [日期]    # 爬取指定报纸的指定日期");
    console.log("  node index.js all [日期]         # 并行爬取所有报纸的指定日期");
    console.log("  node index.js --help            # 显示此帮助信息");
    console.log("");
    console.log("✨ 智能跳过特性:");
    console.log("  - 固定从2025-09-01开始爬取到今天");
    console.log("  - 如果报纸某天目录已存在则自动跳过");
    console.log("  - 多报纸并行爬取，最大并发数: 5");
    console.log("  - 单报纸多日期并行，最大并发数: 3");
    console.log("  - 智能批次处理，避免服务器压力");
    console.log("  - 自动错误恢复和重试机制");
    console.log("");
    console.log("支持的报纸:");
    const newspapers = getAvailableNewspapers();
    newspapers.forEach(name => console.log(`  - ${name}`));
    console.log("");
    console.log("日期格式: YYYY-MM-DD");
    console.log("");
    console.log("示例:");
    console.log("  node index.js                           # 从2025-09-01开始爬取所有报纸");
    console.log("  node index.js 中国消费者报 2025-01-01     # 爬取指定报纸的指定日期");
    console.log("  node index.js all 2025-01-01           # 并行爬取所有报纸的指定日期");
    console.log("  node index.js 中华读书报                 # 从2025-09-01开始爬取指定报纸");
}

/**
 * 主函数
 */
async function main() {
    const args = process.argv.slice(2);

    // 检查帮助参数
    if (args.includes('--help') || args.includes('-h')) {
        showHelp();
        return;
    }

    if (args.length === 0) {
        // 默认从固定日期开始爬取所有报纸
        console.log("🚀 默认模式：从2025-09-01开始爬取所有报纸");
        console.log("⚡ 并行处理已启用，大幅提升爬取速度！");
        console.log("✨ 智能跳过已启用，自动跳过已存在目录！");
        console.log("💡 提示：使用 --help 查看更多用法");
        await crawlAllNewspapersDateRange();
        return;
    }

    const newspaperName = args[0];
    let dateStr = args[1];

    // 处理日期
    if (!dateStr) {
        // 如果没有指定日期，从固定日期开始爬取
        console.log(`🚀 默认模式：从2025-09-01开始爬取 ${newspaperName}`);
        console.log("⚡ 并行处理已启用，大幅提升爬取速度！");
        console.log("✨ 智能跳过已启用，自动跳过已存在目录！");
        console.log("💡 提示：使用 --help 查看更多用法");
        await crawlNewspaperDateRange(newspaperName);
        return;
    }

    const [year, month, day] = dateStr.split('-');
    if (!year || !month || !day) {
        console.log("❌ 日期格式错误，请使用 YYYY-MM-DD 格式");
        return;
    }

    console.log(`🚀 开始爬取任务 - 日期: ${year}-${month}-${day}`);

    if (newspaperName === 'all') {
        // 并行爬取所有报纸
        const newspapers = getAvailableNewspapers();
        console.log(`🚀 并行爬取所有报纸，最大并发数: 5`);

        const results = await processInBatches(
            newspapers.map(name => () => crawlNewspaper(name, year, month, day)),
            5
        );

        let totalSuccess = 0;
        let totalSkipped = 0;
        let totalPages = 0;
        let totalArticles = 0;

        results.forEach(result => {
            if (result.success) {
                totalSuccess++;
                totalPages += result.pages;
                totalArticles += result.articles;
            } else if (result.skipped) {
                totalSkipped++;
            }
        });

        console.log(`\n🎊 全部任务完成!`);
        console.log(`📊 统计: ${totalSuccess} 个报纸成功, ${totalSkipped} 个报纸跳过, ${newspapers.length - totalSuccess - totalSkipped} 个报纸失败`);
        console.log(`📊 内容: ${totalPages} 个版面, ${totalArticles} 篇文章`);

    } else {
        // 爬取指定报纸
        const newspapers = getAvailableNewspapers();
        if (!newspapers.includes(newspaperName)) {
            console.log(`❌ 不支持的报纸: ${newspaperName}`);
            console.log("支持的报纸:");
            newspapers.forEach(name => console.log(`  - ${name}`));
            return;
        }

        const result = await crawlNewspaper(newspaperName, year, month, day);
        if (result.success) {
            console.log(`\n🎊 任务完成! ${result.pages} 个版面, ${result.articles} 篇文章`);
        } else if (result.skipped) {
            console.log(`\n⚠️  任务跳过: ${newspaperName} 当天没有版面`);
        } else {
            console.log(`\n❌ 任务失败`);
        }
    }
}

// 运行主程序
if (import.meta.url === `file://${process.argv[1]}`) {
    main().catch(console.error);
}
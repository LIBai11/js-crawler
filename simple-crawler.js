#!/usr/bin/env node

/**
 * 简化的统一爬虫调度器
 * 功能：
 * 1. 检查报纸最大日期，如果是今天则跳过
 * 2. 先执行 index.js 爬虫
 * 3. 再执行 demp/crawler.js 爬虫
 */

import fs from 'fs/promises';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import cron from 'node-cron';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// 获取今天的日期字符串 (YYYY-MM-DD)
function getTodayDateString() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

// 检查报纸的最大日期是否为今天
async function checkNewspaperLatestDate(newspaperName) {
    try {
        const articleDir = path.join(__dirname, 'demp', 'articles', newspaperName);
        
        // 检查报纸目录是否存在
        try {
            await fs.access(articleDir);
        } catch (error) {
            console.log(`  📁 报纸目录不存在: ${newspaperName}`);
            return false; // 目录不存在，需要爬取
        }
        
        // 读取目录下的所有日期文件夹
        const folders = await fs.readdir(articleDir, { withFileTypes: true });
        const dateFolders = folders
            .filter(dirent => dirent.isDirectory())
            .map(dirent => dirent.name)
            .filter(name => /^\d{4}-\d{2}-\d{2}$/.test(name))
            .sort()
            .reverse(); // 降序排列，最新的在前面
        
        if (dateFolders.length === 0) {
            console.log(`  📅 没有找到日期文件夹: ${newspaperName}`);
            return false; // 没有日期文件夹，需要爬取
        }
        
        const latestDate = dateFolders[0];
        const today = getTodayDateString();
        
        if (latestDate === today) {
            console.log(`  ✅ ${newspaperName} 最新日期是今天 (${today})，跳过爬取`);
            return true; // 已经是今天，可以跳过
        } else {
            console.log(`  📆 ${newspaperName} 最新日期是 ${latestDate}，需要爬取到今天`);
            return false; // 不是今天，需要爬取
        }
        
    } catch (error) {
        console.log(`  ❌ 检查 ${newspaperName} 日期失败: ${error.message}`);
        return false; // 检查失败，执行爬取
    }
}

// 获取所有报纸列表并检查是否需要爬取
async function checkAllNewspapers() {
    try {
        // 从 config.js 获取报纸列表
        const { getAvailableNewspapers } = await import('./config.js');
        const newspapers = getAvailableNewspapers();
        
        console.log(`📰 检查 ${newspapers.length} 个报纸的最新日期...`);
        
        let skipCount = 0;
        let needCrawlCount = 0;
        
        for (const newspaper of newspapers) {
            const canSkip = await checkNewspaperLatestDate(newspaper);
            if (canSkip) {
                skipCount++;
            } else {
                needCrawlCount++;
            }
        }
        
        console.log(`\n📊 检查结果: ${needCrawlCount} 个报纸需要爬取, ${skipCount} 个报纸可跳过`);
        
        if (needCrawlCount === 0) {
            console.log('🎉 所有报纸都已是最新数据，无需爬取！');
            return false; // 不需要爬取
        }
        
        return true; // 需要爬取
        
    } catch (error) {
        console.log(`❌ 检查报纸失败: ${error.message}`);
        return true; // 检查失败时执行爬取
    }
}

// 执行单个爬虫脚本
async function runCrawler(scriptPath, scriptName, args = []) {
    return new Promise((resolve) => {
        console.log(`🚀 开始执行: ${scriptName}`);
        console.log(`📝 命令: node ${scriptPath} ${args.join(' ')}`);
        
        const startTime = new Date();
        
        const process = spawn('node', [scriptPath, ...args], {
            stdio: ['ignore', 'pipe', 'pipe'],
            cwd: __dirname
        });

        let stdout = '';
        let stderr = '';

        process.stdout.on('data', (data) => {
            const output = data.toString();
            stdout += output;
            
            // 实时输出重要信息
            const lines = output.split('\n').filter(line => line.trim());
            for (const line of lines) {
                if (line.includes('完成') || line.includes('失败') || 
                    line.includes('开始爬取') || line.includes('爬取完成') ||
                    line.includes('🎊') || line.includes('📊') ||
                    line.includes('✅') || line.includes('❌')) {
                    console.log(`  📝 ${line}`);
                }
            }
        });

        process.stderr.on('data', (data) => {
            const error = data.toString();
            stderr += error;
            console.log(`  ⚠️ ${error}`);
        });

        process.on('close', (code) => {
            const endTime = new Date();
            const duration = Math.round((endTime - startTime) / 1000);
            
            if (code === 0) {
                console.log(`✅ ${scriptName} 执行成功，耗时 ${duration} 秒`);
                resolve({ success: true, duration, stdout, stderr });
            } else {
                console.log(`❌ ${scriptName} 执行失败，退出码: ${code}`);
                resolve({ success: false, duration, exitCode: code, stdout, stderr });
            }
        });

        process.on('error', (error) => {
            console.log(`💥 ${scriptName} 执行异常: ${error.message}`);
            resolve({ success: false, error: error.message, stdout, stderr });
        });
    });
}

// 主执行函数
async function main() {
    const startTime = new Date();
    console.log(`🚀 简化爬虫调度器启动 - ${startTime.toLocaleString()}`);
    console.log('━'.repeat(60));
    
    try {
        // 第一步：检查所有报纸的最新日期
        console.log('\n📋 第一步：检查报纸最新日期...');
        const needCrawl = await checkAllNewspapers();
        
        if (!needCrawl) {
            console.log('\n🎉 所有报纸已是最新，程序结束！');
            return;
        }
        
        console.log('━'.repeat(60));
        
        // 第二步：执行主爬虫 (index.js)
        console.log('\n📰 第二步：执行主爬虫 (index.js)...');
        const indexResult = await runCrawler(
            path.join(__dirname, 'index.js'),
            '主爬虫',
            [] // 使用默认参数
        );
        
        console.log('━'.repeat(60));
        
        // 第三步：执行 demp 爬虫 (demp/crawler.js)
        console.log('\n🤖 第三步：执行 Demp 爬虫 (demp/crawler.js)...');
        const dempResult = await runCrawler(
            path.join(__dirname, 'demp', 'crawler.js'),
            'Demp爬虫',
            [] // 使用默认参数
        );
        
        // 汇总结果
        const endTime = new Date();
        const totalDuration = Math.round((endTime - startTime) / 1000);
        
        console.log('━'.repeat(60));
        console.log('🎊 简化爬虫调度器执行完成！');
        console.log(`⏱️  总耗时: ${Math.floor(totalDuration / 60)}分${totalDuration % 60}秒`);
        console.log(`📊 主爬虫: ${indexResult.success ? '✅ 成功' : '❌ 失败'} (${indexResult.duration}s)`);
        console.log(`📊 Demp爬虫: ${dempResult.success ? '✅ 成功' : '❌ 失败'} (${dempResult.duration}s)`);
        
        const successCount = [indexResult, dempResult].filter(r => r.success).length;
        console.log(`📊 成功率: ${successCount}/2 (${(successCount / 2 * 100).toFixed(1)}%)`);
        
        // 根据结果设置退出码
        if (successCount === 2) {
            console.log('🎉 所有爬虫都执行成功！');
            process.exit(0);
        } else {
            console.log('⚠️ 部分爬虫执行失败，请检查日志');
            process.exit(1);
        }
        
    } catch (error) {
        console.log(`💥 调度器执行异常: ${error.message}`);
        process.exit(1);
    }
}

// 启动定时任务
function startScheduler() {
    console.log('⏰ 定时任务已启动，每天中午12:00执行爬虫');
    console.log('按 Ctrl+C 停止定时任务\n');
    
    // 设置定时任务：每天中午12:00执行
    cron.schedule('0 12 * * *', async () => {
        console.log('━'.repeat(60));
        console.log(`⏰ 定时任务触发 - ${new Date().toLocaleString()}`);
        console.log('━'.repeat(60));
        
        try {
            await main();
        } catch (error) {
            console.error(`定时任务执行失败: ${error.message}`);
        }
        
        console.log('\n⏰ 等待下次定时任务...\n');
    }, {
        scheduled: true,
        timezone: "Asia/Shanghai"
    });
    
    // 保持进程运行
    console.log('定时任务正在运行中... (按 Ctrl+C 停止)');
    
    // 显示下次执行时间
    const nextRun = new Date();
    nextRun.setHours(12, 0, 0, 0);
    if (nextRun <= new Date()) {
        nextRun.setDate(nextRun.getDate() + 1);
    }
    console.log(`📅 下次执行时间: ${nextRun.toLocaleString()}`);
}

// 显示帮助信息
function showHelp() {
    console.log(`
🚀 简化爬虫调度器
===============

功能说明:
  1️⃣  检查所有报纸的最新日期
  2️⃣  如果最新日期是今天，则跳过该报纸的爬取
  3️⃣  先执行主爬虫 (index.js)
  4️⃣  再执行 Demp 爬虫 (demp/crawler.js)

使用方法:
  node simple-crawler.js           # 执行完整的爬虫流程
  node simple-crawler.js --cron    # 启动定时任务（每天12:00执行）
  node simple-crawler.js -h        # 显示此帮助信息

特点:
  ✨ 智能跳过已经爬取今天数据的报纸
  🔄 按顺序执行两个爬虫
  📝 实时显示执行进度和结果
  ⚡ 简单高效的单命令执行
  ⏰ 支持定时任务自动执行

定时任务:
  🕐 执行时间: 每天中午12:00 (北京时间)
  🛑 停止方式: 按 Ctrl+C

日志目录: ./automation-logs/
文章目录: ./demp/articles/
`);
}

// 解析命令行参数
if (process.argv.includes('-h') || process.argv.includes('--help')) {
    showHelp();
    process.exit(0);
}

// 检查是否启动定时任务
if (process.argv.includes('--cron') || process.argv.includes('--scheduler')) {
    startScheduler();
    // 不退出进程，保持定时任务运行
} else {
    // 启动主程序
    if (import.meta.url === `file://${process.argv[1]}`) {
        main().catch(console.error);
    }
}

// 处理进程信号
process.on('SIGINT', () => {
    console.log('\n🛑 接收到中断信号，程序退出...');
    process.exit(0);
});

process.on('SIGTERM', () => {
    console.log('\n🛑 接收到终止信号，程序退出...');
    process.exit(0);
});


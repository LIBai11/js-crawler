/**
 * 日期工具函数 - 智能检测最后爬取日期
 */

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export class DateUtils {
  static async getLastCrawledDate() {
    try {
      const articlesDir = path.join(__dirname, 'demp', 'articles');
      
      // 检查articles目录是否存在
      try {
        await fs.access(articlesDir);
      } catch {
        console.log('📅 demp/articles目录不存在，将从2025-01-01开始爬取');
        return '2025-01-01';
      }

      // 获取所有报纸目录
      const newspapers = await fs.readdir(articlesDir, { withFileTypes: true });
      const newspaperDirs = newspapers.filter(dirent => dirent.isDirectory()).map(dirent => dirent.name);

      if (newspaperDirs.length === 0) {
        console.log('📅 未找到报纸数据，将从2025-01-01开始爬取');
        return '2025-01-01';
      }

      const allDates = new Set();

      // 遍历每个报纸目录，收集所有日期
      for (const newspaper of newspaperDirs) {
        try {
          const newspaperPath = path.join(articlesDir, newspaper);
          const items = await fs.readdir(newspaperPath, { withFileTypes: true });
          
          // 过滤出日期目录（8位数字）
          const dateDirs = items
            .filter(dirent => dirent.isDirectory())
            .map(dirent => dirent.name)
            .filter(name => /^\d{4}/.test(name));

          dateDirs.forEach(date => allDates.add(date));
        } catch (error) {
          console.log(`⚠️ 读取 ${newspaper} 目录失败:`, error.message);
        }
      }

      if (allDates.size === 0) {
        console.log('📅 未找到任何日期数据，将从2025-01-01开始爬取');
        return '2025-01-01';
      }

      // 获取最新日期
      const sortedDates = Array.from(allDates).sort();
      const lastDate = sortedDates[sortedDates.length - 1];
      
      // 转换为YYYY-MM-DD格式
      const formattedLastDate = this.formatDate(lastDate);
      
      console.log(`📅 检测到最后爬取日期: ${formattedLastDate}`);
      console.log(`📊 共找到 ${allDates.size} 个不同日期，涵盖 ${newspaperDirs.length} 个报纸`);
      
      return formattedLastDate;
      
    } catch (error) {
      console.error('❌ 检测最后爬取日期失败:', error.message);
      console.log('📅 将从2025-01-01开始爬取');
      return '2025-01-01';
    }
  }

  static formatDate(dateStr) {
    // 将YYYYMMDD转换为YYYY-MM-DD
    if (dateStr.length === 8) {
      return `${dateStr.slice(0, 4)}-${dateStr.slice(4, 6)}-${dateStr.slice(6, 8)}`;
    }
    return dateStr;
  }

  static parseDate(dateStr) {
    // 将YYYY-MM-DD转换为YYYYMMDD
    return dateStr.replace(/-/g, '');
  }

  static getTodayDate() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  static generateDateRange(startDate, endDate) {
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

  static async getDateRangeForCrawling() {
    const lastDate = await this.getLastCrawledDate();
    const today = this.getTodayDate();
    
    // 如果最后日期就是今天，只爬取今天
    if (lastDate === today) {
      console.log(`✅ 最后日期与今天相同 (${today})，只需爬取今天的数据`);
      return {
        startDate: today,
        endDate: today,
        dates: this.generateDateRange(today, today),
        isOnlyToday: true
      };
    }
    
    // 从最后日期的下一天开始到今天
    const lastDateObj = new Date(lastDate);
    lastDateObj.setDate(lastDateObj.getDate());
    let actualStartDate = `${lastDateObj.getFullYear()}-${String(lastDateObj.getMonth() + 1).padStart(2, '0')}-${String(lastDateObj.getDate()).padStart(2, '0')}`;
    console.log(`📅 需要爬取从 ${actualStartDate} 到 ${today} 的数据`);
    // 强制从 2025-09-10 开始爬取
    // actualStartDate = '2025-09-10';
    
    return {
      startDate: actualStartDate,
      endDate: today,
      dates: this.generateDateRange(actualStartDate, today),
      isOnlyToday: false,
      lastCrawledDate: lastDate
    };
  }

  static async getCrawlingSummary() {
    try {
      const dateRange = await this.getDateRangeForCrawling();
      const dayCount = dateRange.dates.length;
      
      console.log('\n📊 爬取计划摘要:');
      console.log('==================');
      console.log(`📅 开始日期: ${dateRange.startDate}`);
      console.log(`📅 结束日期: ${dateRange.endDate}`);
      console.log(`📊 总天数: ${dayCount} 天`);
      
      if (dateRange.lastCrawledDate) {
        console.log(`📋 最后爬取: ${dateRange.lastCrawledDate}`);
      }
      
      if (dateRange.isOnlyToday) {
        console.log(`✨ 状态: 只需爬取今天的数据`);
      } else {
        console.log(`🔄 状态: 需要爬取 ${dayCount} 天的增量数据`);
      }
      console.log('==================\n');
      return dateRange;
    } catch (error) {
      console.error('❌ 获取爬取摘要失败:', error.message);
      throw error;
    }
  }
} 
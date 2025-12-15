import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import logger from './logger.js';
import config from './config.js';

class HealthMonitor {
  constructor() {
    this.metrics = {
      startTime: Date.now(),
      lastHealthCheck: null,
      totalCrawls: 0,
      successfulCrawls: 0,
      failedCrawls: 0,
      totalArticles: 0,
      errors: [],
      performance: {
        averageResponseTime: 0,
        maxResponseTime: 0,
        minResponseTime: Infinity
      },
      resources: {
        memoryUsage: {},
        diskUsage: {},
        cpuUsage: 0
      }
    };
    
    this.alerts = new Set();
    this.healthChecks = new Map();
    this.isMonitoring = false;
  }

  async init() {
    await this.registerHealthChecks();
    if (config.get('monitoring.enabled')) {
      this.startMonitoring();
    }
    logger.info('MONITOR', '健康监控器已初始化');
  }

  async registerHealthChecks() {
    // 注册各种健康检查
    this.healthChecks.set('disk_space', this.checkDiskSpace.bind(this));
    this.healthChecks.set('memory_usage', this.checkMemoryUsage.bind(this));
    this.healthChecks.set('log_files', this.checkLogFiles.bind(this));
    this.healthChecks.set('config_files', this.checkConfigFiles.bind(this));
    this.healthChecks.set('storage_permissions', this.checkStoragePermissions.bind(this));
    this.healthChecks.set('network_connectivity', this.checkNetworkConnectivity.bind(this));
  }

  startMonitoring() {
    if (this.isMonitoring) return;
    
    this.isMonitoring = true;
    const interval = config.get('monitoring.healthCheckInterval', 300000);
    
    this.monitorInterval = setInterval(async () => {
      await this.performHealthCheck();
    }, interval);
    
    logger.info('MONITOR', `健康检查已启动，间隔 ${interval}ms`);
  }

  stopMonitoring() {
    if (this.monitorInterval) {
      clearInterval(this.monitorInterval);
      this.isMonitoring = false;
      logger.info('MONITOR', '健康检查已停止');
    }
  }

  async performHealthCheck() {
    const results = {};
    const startTime = Date.now();
    
    for (const [name, checkFn] of this.healthChecks) {
      try {
        const result = await checkFn();
        results[name] = {
          status: result.healthy ? 'healthy' : 'unhealthy',
          ...result
        };
        
        if (!result.healthy) {
          await this.handleUnhealthyCheck(name, result);
        }
      } catch (error) {
        results[name] = {
          status: 'error',
          message: error.message,
          healthy: false
        };
        logger.error('MONITOR', `健康检查失败: ${name}`, { error: error.message });
      }
    }
    
    const checkDuration = Date.now() - startTime;
    this.metrics.lastHealthCheck = new Date().toISOString();
    
    // 更新性能指标
    this.updatePerformanceMetrics(checkDuration);
    
    // 记录整体健康状态
    const overallHealthy = Object.values(results).every(r => r.healthy);
    
    await logger.health('SYSTEM', overallHealthy ? 'healthy' : 'unhealthy', {
      checks: Object.keys(results).length,
      duration: checkDuration,
      results
    });
    
    return {
      overall: overallHealthy ? 'healthy' : 'unhealthy',
      timestamp: this.metrics.lastHealthCheck,
      duration: checkDuration,
      checks: results
    };
  }

  async handleUnhealthyCheck(checkName, result) {
    const alertKey = `${checkName}_${result.code || 'unknown'}`;
    
    if (!this.alerts.has(alertKey)) {
      this.alerts.add(alertKey);
      
      // 发送告警
      await this.sendAlert({
        type: 'health_check',
        check: checkName,
        message: result.message,
        details: result,
        timestamp: new Date().toISOString()
      });
      
      // 24小时后清除告警状态
      setTimeout(() => {
        this.alerts.delete(alertKey);
      }, 24 * 60 * 60 * 1000);
    }
  }

  // 各种健康检查实现
  async checkDiskSpace() {
    try {
      const articlesDir = config.get('storage.articlesDir', './articles');
      const stats = await fs.stat(articlesDir);
      
      // 简单的磁盘空间检查（这里可以优化）
      const freeSpace = await this.getFreeSpace(articlesDir);
      const threshold = config.get('monitoring.alertThresholds.diskUsage', 0.9);
      
      const usageRatio = 1 - (freeSpace / (10 * 1024 * 1024 * 1024)); // 假设10GB总空间
      this.metrics.resources.diskUsage = {
        free: freeSpace,
        usageRatio: usageRatio
      };
      
      return {
        healthy: usageRatio < threshold,
        message: `磁盘使用率 ${(usageRatio * 100).toFixed(1)}%`,
        usage: usageRatio,
        freeSpace: freeSpace
      };
    } catch (error) {
      return {
        healthy: false,
        message: `磁盘检查失败: ${error.message}`,
        error: error.message
      };
    }
  }

  async getFreeSpace(dirPath) {
    return new Promise((resolve, reject) => {
      const process = spawn('df', ['-k', dirPath]);
      let output = '';
      
      process.stdout.on('data', (data) => {
        output += data.toString();
      });
      
      process.on('close', (code) => {
        if (code === 0) {
          const lines = output.trim().split('\n');
          const stats = lines[1].split(/\s+/);
          const freeKB = parseInt(stats[3]);
          resolve(freeKB * 1024); // 转换为字节
        } else {
          resolve(1024 * 1024 * 1024); // 默认1GB
        }
      });
      
      process.on('error', () => {
        resolve(1024 * 1024 * 1024); // 默认1GB
      });
    });
  }

  async checkMemoryUsage() {
    const memoryUsage = process.memoryUsage();
    const totalMemory = require('os').totalmem();
    const freeMemory = require('os').freemem();
    
    this.metrics.resources.memoryUsage = {
      rss: memoryUsage.rss,
      heapUsed: memoryUsage.heapUsed,
      heapTotal: memoryUsage.heapTotal,
      external: memoryUsage.external,
      systemTotal: totalMemory,
      systemFree: freeMemory
    };
    
    const systemUsageRatio = (totalMemory - freeMemory) / totalMemory;
    const threshold = 0.9;
    
    return {
      healthy: systemUsageRatio < threshold && memoryUsage.heapUsed < (512 * 1024 * 1024),
      message: `系统内存使用率 ${(systemUsageRatio * 100).toFixed(1)}%`,
      systemUsage: systemUsageRatio,
      processMemory: memoryUsage
    };
  }

  async checkLogFiles() {
    try {
      const logDir = config.get('logging.dir', './logs');
      const files = await fs.readdir(logDir);
      const logFiles = files.filter(f => f.endsWith('.log'));
      
      let totalSize = 0;
      for (const file of logFiles) {
        const stats = await fs.stat(path.join(logDir, file));
        totalSize += stats.size;
      }
      
      const maxSize = 100 * 1024 * 1024; // 100MB
      
      return {
        healthy: totalSize < maxSize,
        message: `日志文件总大小 ${(totalSize / 1024 / 1024).toFixed(1)}MB`,
        fileCount: logFiles.length,
        totalSize: totalSize
      };
    } catch (error) {
      return {
        healthy: false,
        message: `日志文件检查失败: ${error.message}`,
        error: error.message
      };
    }
  }

  async checkConfigFiles() {
    try {
      const configFiles = [
        config.get('datasources.configFiles.titleContent'),
        config.get('datasources.configFiles.urls')
      ];
      
      const results = [];
      for (const configFile of configFiles) {
        try {
          await fs.access(configFile);
          const stats = await fs.stat(configFile);
          results.push({
            file: configFile,
            exists: true,
            size: stats.size,
            modified: stats.mtime
          });
        } catch (error) {
          results.push({
            file: configFile,
            exists: false,
            error: error.message
          });
        }
      }
      
      const allExist = results.every(r => r.exists);
      
      return {
        healthy: allExist,
        message: allExist ? '所有配置文件正常' : '部分配置文件缺失',
        files: results
      };
    } catch (error) {
      return {
        healthy: false,
        message: `配置文件检查失败: ${error.message}`,
        error: error.message
      };
    }
  }

  async checkStoragePermissions() {
    try {
      const dirs = [
        config.get('storage.articlesDir'),
        config.get('logging.dir'),
        config.get('storage.tempDir', './tmp')
      ];
      
      const results = [];
      for (const dir of dirs) {
        try {
          await fs.access(dir, fs.constants.R_OK | fs.constants.W_OK);
          results.push({ dir, accessible: true });
        } catch (error) {
          results.push({ dir, accessible: false, error: error.message });
        }
      }
      
      const allAccessible = results.every(r => r.accessible);
      
      return {
        healthy: allAccessible,
        message: allAccessible ? '存储目录权限正常' : '部分目录无法访问',
        directories: results
      };
    } catch (error) {
      return {
        healthy: false,
        message: `存储权限检查失败: ${error.message}`,
        error: error.message
      };
    }
  }

  async checkNetworkConnectivity() {
    try {
      const testUrls = [
        config.get('api.jina.baseURL'),
        config.get('api.openai.baseURL')
      ];
      
      const results = [];
      for (const url of testUrls) {
        if (!url) continue;
        
        try {
          const response = await fetch(url, {
            method: 'HEAD',
            timeout: 5000
          });
          results.push({
            url,
            accessible: response.ok,
            status: response.status
          });
        } catch (error) {
          results.push({
            url,
            accessible: false,
            error: error.message
          });
        }
      }
      
      const accessibleCount = results.filter(r => r.accessible).length;
      
      return {
        healthy: accessibleCount > 0,
        message: `${accessibleCount}/${results.length} 个服务可访问`,
        services: results
      };
    } catch (error) {
      return {
        healthy: false,
        message: `网络连接检查失败: ${error.message}`,
        error: error.message
      };
    }
  }

  updatePerformanceMetrics(duration) {
    const perf = this.metrics.performance;
    
    if (perf.minResponseTime === Infinity) {
      perf.minResponseTime = duration;
    } else {
      perf.minResponseTime = Math.min(perf.minResponseTime, duration);
    }
    
    perf.maxResponseTime = Math.max(perf.maxResponseTime, duration);
    
    // 简单的移动平均
    if (perf.averageResponseTime === 0) {
      perf.averageResponseTime = duration;
    } else {
      perf.averageResponseTime = (perf.averageResponseTime * 0.9) + (duration * 0.1);
    }
  }

  async sendAlert(alert) {
    await logger.error('ALERT', alert.message, alert);
    
    const webhookUrl = config.get('monitoring.webhookUrl');
    if (webhookUrl) {
      try {
        await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: `🚨 报纸爬虫告警: ${alert.message}`,
            alert: alert
          })
        });
      } catch (error) {
        logger.error('MONITOR', 'Webhook告警发送失败', { error: error.message });
      }
    }
  }

  // 记录爬虫指标
  recordCrawlStart() {
    this.currentCrawlStart = Date.now();
  }

  recordCrawlEnd(success, articlesCount = 0, errors = []) {
    if (!this.currentCrawlStart) return;
    
    const duration = Date.now() - this.currentCrawlStart;
    
    this.metrics.totalCrawls++;
    if (success) {
      this.metrics.successfulCrawls++;
      this.metrics.totalArticles += articlesCount;
    } else {
      this.metrics.failedCrawls++;
    }
    
    // 记录错误
    this.metrics.errors.push(...errors.map(error => ({
      timestamp: new Date().toISOString(),
      message: error.message || error,
      stack: error.stack
    })));
    
    // 只保留最近100个错误
    if (this.metrics.errors.length > 100) {
      this.metrics.errors = this.metrics.errors.slice(-100);
    }
    
    this.updatePerformanceMetrics(duration);
    
    logger.metric('CRAWL_DURATION', duration, 'ms', {
      success,
      articles: articlesCount,
      errors: errors.length
    });
  }

  getMetrics() {
    const uptime = Date.now() - this.metrics.startTime;
    const successRate = this.metrics.totalCrawls > 0 
      ? this.metrics.successfulCrawls / this.metrics.totalCrawls 
      : 0;
    
    return {
      ...this.metrics,
      uptime,
      successRate,
      computed: {
        articlesPerCrawl: this.metrics.successfulCrawls > 0 
          ? this.metrics.totalArticles / this.metrics.successfulCrawls 
          : 0,
        errorRate: this.metrics.totalCrawls > 0 
          ? this.metrics.failedCrawls / this.metrics.totalCrawls 
          : 0,
        uptimeFormatted: this.formatUptime(uptime)
      }
    };
  }

  formatUptime(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    
    if (days > 0) {
      return `${days}天 ${hours % 24}小时`;
    } else if (hours > 0) {
      return `${hours}小时 ${minutes % 60}分钟`;
    } else {
      return `${minutes}分钟 ${seconds % 60}秒`;
    }
  }

  // 生成监控报告
  async generateReport() {
    const healthStatus = await this.performHealthCheck();
    const metrics = this.getMetrics();
    const logStats = await logger.getLogStats();
    
    const report = {
      timestamp: new Date().toISOString(),
      health: healthStatus,
      metrics,
      logs: logStats,
      config: config.getSafeConfig()
    };
    
    return report;
  }

  // 保存监控报告
  async saveReport(filePath) {
    const report = await this.generateReport();
    await fs.writeFile(filePath, JSON.stringify(report, null, 2));
    logger.info('MONITOR', `监控报告已保存: ${filePath}`);
    return report;
  }
}

// 创建全局监控器实例
const monitor = new HealthMonitor();

export default monitor;
export { HealthMonitor };
import fs from 'fs/promises';
import path from 'path';

class ConfigManager {
  constructor(options = {}) {
    this.configPath = options.configPath || './config';
    this.environment = process.env.NODE_ENV || 'development';
    this.config = {};
    this.watchers = new Map();
  }

  async init() {
    await this.loadEnvironmentConfig();
    await this.loadFileConfig();
    this.validateConfig();
  }

  async loadEnvironmentConfig() {
    // 基础配置
    this.config = {
      // 应用配置
      app: {
        name: process.env.APP_NAME || 'newspaper-crawler',
        version: process.env.APP_VERSION || '1.0.0',
        environment: this.environment,
        timezone: process.env.TZ || 'Asia/Shanghai'
      },

      // 调度器配置
      scheduler: {
        enabled: process.env.SCHEDULER_ENABLED !== 'false',
        times: this.parseScheduleTimes(process.env.SCHEDULE_TIMES || '8:00,14:00,20:00'),
        checkInterval: parseInt(process.env.SCHEDULE_CHECK_INTERVAL) || 60000,
        maxConcurrentJobs: parseInt(process.env.MAX_CONCURRENT_JOBS) || 1
      },

      // 爬虫配置
      crawler: {
        // 并发控制
        newspaperConcurrency: parseInt(process.env.NEWSPAPER_CONCURRENCY) || 10,
        dateConcurrency: parseInt(process.env.DATE_CONCURRENCY) || 5,
        pageConcurrency: parseInt(process.env.PAGE_CONCURRENCY) || 5,
        articleConcurrency: parseInt(process.env.ARTICLE_CONCURRENCY) || 5,
        
        // 延迟控制
        batchDelay: parseInt(process.env.BATCH_DELAY) || 100,
        newspaperDelay: parseInt(process.env.NEWSPAPER_DELAY) || 10,
        
        // 功能开关
        skipExistingArticles: process.env.SKIP_EXISTING_ARTICLES !== 'false',
        autoRetry: process.env.AUTO_RETRY !== 'false',
        enableMetrics: process.env.ENABLE_METRICS !== 'false',
        
        // 日期范围（相对于今天）
        dateRangeStart: parseInt(process.env.DATE_RANGE_START) || 0,  // 0 = 今天
        dateRangeEnd: parseInt(process.env.DATE_RANGE_END) || 0,      // 0 = 今天
        
        // 请求配置
        timeout: parseInt(process.env.REQUEST_TIMEOUT) || 30000,
        userAgent: process.env.USER_AGENT || 'Mozilla/5.0 (compatible; NewspaperCrawler/1.0)',
        maxRetries: parseInt(process.env.MAX_RETRIES) || 3,
        retryDelay: parseInt(process.env.RETRY_DELAY) || 2000
      },

      // API 配置
      api: {
        openai: {
          apiKey: process.env.OPENAI_API_KEY || 'c6b58699-3fd3-4497-9aee-ad18e920c24d',
          baseURL: process.env.OPENAI_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3',
          model: process.env.OPENAI_MODEL || 'doubao-seed-1-6-250615',
          timeout: parseInt(process.env.OPENAI_TIMEOUT) || 60000
        },
        jina: {
          baseURL: process.env.JINA_BASE_URL || 'https://r.jina.ai',
          apiKey: process.env.JINA_API_KEY || '',
          returnFormat: process.env.JINA_RETURN_FORMAT || 'html',
          timeout: parseInt(process.env.JINA_TIMEOUT) || 60000
        }
      },

      // 代理配置
      proxy: {
        enabled: process.env.PROXY_ENABLED === 'true',
        url: process.env.PROXY_URL || 'http://127.0.0.1:7890',
        timeout: parseInt(process.env.PROXY_TIMEOUT) || 10000
      },

      // 存储配置
      storage: {
        articlesDir: process.env.ARTICLES_DIR || './articles',
        backupDir: process.env.BACKUP_DIR || './backups',
        tempDir: process.env.TEMP_DIR || './tmp',
        maxDiskUsage: process.env.MAX_DISK_USAGE || '10GB',
        cleanupOlderThan: parseInt(process.env.CLEANUP_OLDER_THAN) || 90 // 天数
      },

      // 日志配置
      logging: {
        level: process.env.LOG_LEVEL || 'info',
        dir: process.env.LOG_DIR || './logs',
        maxFiles: parseInt(process.env.LOG_MAX_FILES) || 30,
        enableConsole: process.env.LOG_CONSOLE !== 'false',
        enableFile: process.env.LOG_FILE !== 'false',
        enableRotation: process.env.LOG_ROTATION !== 'false'
      },

      // 监控配置
      monitoring: {
        enabled: process.env.MONITORING_ENABLED === 'true',
        healthCheckInterval: parseInt(process.env.HEALTH_CHECK_INTERVAL) || 300000, // 5分钟
        metricsPort: parseInt(process.env.METRICS_PORT) || 3001,
        webhookUrl: process.env.WEBHOOK_URL || '',
        alertThresholds: {
          errorRate: parseFloat(process.env.ALERT_ERROR_RATE) || 0.1,
          responseTime: parseInt(process.env.ALERT_RESPONSE_TIME) || 30000,
          diskUsage: parseFloat(process.env.ALERT_DISK_USAGE) || 0.9
        }
      },

      // 数据源配置
      datasources: {
        configFiles: {
          titleContent: process.env.TITLE_CONTENT_CONFIG || path.join(path.dirname(new URL(import.meta.url).pathname), '../newspaper_title_content_paths.json'),
          urls: process.env.URLS_CONFIG || path.join(path.dirname(new URL(import.meta.url).pathname), '../newspaper_urls.json')
        },
        encoding: {
          default: process.env.DEFAULT_ENCODING || 'utf8',
          fallback: process.env.FALLBACK_ENCODING || 'gbk'
        }
      }
    };
  }

  parseScheduleTimes(timesStr) {
    try {
      return timesStr.split(',').map(time => {
        const [hour, minute] = time.trim().split(':').map(Number);
        return { hour, minute };
      });
    } catch (error) {
      return [{ hour: 8, minute: 0 }]; // 默认值
    }
  }

  async loadFileConfig() {
    try {
      const configFiles = [
        `config.${this.environment}.json`,
        'config.json',
        'config.local.json'
      ];

      for (const filename of configFiles) {
        const filePath = path.join(this.configPath, filename);
        try {
          const fileContent = await fs.readFile(filePath, 'utf8');
          const fileConfig = JSON.parse(fileContent);
          this.mergeConfig(this.config, fileConfig);
          console.log(`✅ 加载配置文件: ${filename}`);
        } catch (error) {
          if (error.code !== 'ENOENT') {
            console.warn(`⚠️ 读取配置文件失败 ${filename}:`, error.message);
          }
        }
      }
    } catch (error) {
      console.warn('⚠️ 加载文件配置失败:', error.message);
    }
  }

  mergeConfig(target, source) {
    for (const key in source) {
      if (source[key] !== null && typeof source[key] === 'object' && !Array.isArray(source[key])) {
        if (!target[key]) target[key] = {};
        this.mergeConfig(target[key], source[key]);
      } else {
        target[key] = source[key];
      }
    }
  }

  validateConfig() {
    const errors = [];

    // 验证必需的配置项
    if (!this.config.api.openai.apiKey) {
      errors.push('缺少 OpenAI API Key');
    }

    if (this.config.crawler.newspaperConcurrency < 1) {
      errors.push('报纸并发数必须大于0');
    }

    if (this.config.scheduler.times.length === 0) {
      errors.push('必须配置至少一个调度时间');
    }

    // 验证目录路径
    const requiredDirs = [
      this.config.storage.articlesDir,
      this.config.logging.dir
    ];

    for (const dir of requiredDirs) {
      if (!dir || typeof dir !== 'string') {
        errors.push(`无效的目录路径: ${dir}`);
      }
    }

    if (errors.length > 0) {
      console.error('❌ 配置验证失败:');
      errors.forEach(error => console.error(`  - ${error}`));
      throw new Error(`配置验证失败: ${errors.join(', ')}`);
    }

    console.log('✅ 配置验证通过');
  }

  get(path, defaultValue = undefined) {
    const keys = path.split('.');
    let value = this.config;
    
    for (const key of keys) {
      if (value === null || value === undefined || typeof value !== 'object') {
        return defaultValue;
      }
      value = value[key];
    }
    
    return value !== undefined ? value : defaultValue;
  }

  set(path, value) {
    const keys = path.split('.');
    let target = this.config;
    
    for (let i = 0; i < keys.length - 1; i++) {
      const key = keys[i];
      if (!target[key] || typeof target[key] !== 'object') {
        target[key] = {};
      }
      target = target[key];
    }
    
    target[keys[keys.length - 1]] = value;
  }

  // 获取今日的日期范围
  getTodayDateRange() {
    const today = new Date();
    const start = new Date(today);
    const end = new Date(today);
    
    start.setDate(today.getDate() + this.config.crawler.dateRangeStart);
    end.setDate(today.getDate() + this.config.crawler.dateRangeEnd);
    
    return { start, end };
  }

  // 获取运行时配置（可能会动态变化）
  getRuntimeConfig() {
    return {
      ...this.config,
      runtime: {
        startTime: new Date().toISOString(),
        processId: process.pid,
        nodeVersion: process.version,
        platform: process.platform,
        memory: process.memoryUsage(),
        uptime: process.uptime()
      }
    };
  }

  // 监听配置变化
  watch(path, callback) {
    if (!this.watchers.has(path)) {
      this.watchers.set(path, []);
    }
    this.watchers.get(path).push(callback);
  }

  // 触发配置变化事件
  notifyWatchers(path, oldValue, newValue) {
    const callbacks = this.watchers.get(path) || [];
    callbacks.forEach(callback => {
      try {
        callback(newValue, oldValue, path);
      } catch (error) {
        console.error(`配置监听器错误 [${path}]:`, error);
      }
    });
  }

  // 热更新配置
  async reload() {
    const oldConfig = JSON.parse(JSON.stringify(this.config));
    await this.loadFileConfig();
    this.validateConfig();
    
    console.log('🔄 配置已重新加载');
    
    // 通知变化
    this.notifyWatchers('*', oldConfig, this.config);
  }

  // 导出配置到文件
  async exportConfig(filePath) {
    const exportData = {
      timestamp: new Date().toISOString(),
      environment: this.environment,
      config: this.config
    };
    
    await fs.writeFile(filePath, JSON.stringify(exportData, null, 2));
    console.log(`📤 配置已导出到: ${filePath}`);
  }

  // 获取敏感配置的安全版本（隐藏密钥等）
  getSafeConfig() {
    const safeConfig = JSON.parse(JSON.stringify(this.config));
    
    // 隐藏敏感信息
    if (safeConfig.api?.openai?.apiKey) {
      safeConfig.api.openai.apiKey = '***' + safeConfig.api.openai.apiKey.slice(-4);
    }
    if (safeConfig.api?.jina?.apiKey) {
      safeConfig.api.jina.apiKey = '***' + safeConfig.api.jina.apiKey.slice(-4);
    }
    if (safeConfig.monitoring?.webhookUrl) {
      safeConfig.monitoring.webhookUrl = safeConfig.monitoring.webhookUrl.replace(/\/\/.*@/, '//***@');
    }
    
    return safeConfig;
  }
}

// 创建全局配置管理器实例
const config = new ConfigManager();

// 导出便捷函数
export const getConfig = (path, defaultValue) => config.get(path, defaultValue);
export const setConfig = (path, value) => config.set(path, value);
export const initConfig = () => config.init();
export const reloadConfig = () => config.reload();

export { ConfigManager };
export default config;
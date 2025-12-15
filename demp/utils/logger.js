import fs from 'fs/promises';
import path from 'path';

class Logger {
  constructor(options = {}) {
    this.config = {
      logDir: options.logDir || 'logs',
      level: options.level || 'info',
      maxFiles: options.maxFiles || 30,
      enableConsole: options.enableConsole !== false,
      dateFormat: options.dateFormat || 'YYYY-MM-DD',
      ...options
    };
    
    this.levels = {
      error: 0,
      warn: 1, 
      info: 2,
      debug: 3
    };
    
    this.init();
  }

  async init() {
    await this.ensureLogDir();
    await this.cleanOldLogs();
  }

  async ensureLogDir() {
    try {
      await fs.mkdir(this.config.logDir, { recursive: true });
    } catch (error) {
      console.error('创建日志目录失败:', error);
    }
  }

  async cleanOldLogs() {
    try {
      const files = await fs.readdir(this.config.logDir);
      const logFiles = files
        .filter(file => file.endsWith('.log'))
        .map(file => ({
          name: file,
          path: path.join(this.config.logDir, file),
          time: file.match(/\d{4}-\d{2}-\d{2}/)
        }))
        .filter(file => file.time)
        .sort((a, b) => b.time[0].localeCompare(a.time[0]));

      if (logFiles.length > this.config.maxFiles) {
        const filesToDelete = logFiles.slice(this.config.maxFiles);
        for (const file of filesToDelete) {
          await fs.unlink(file.path);
        }
      }
    } catch (error) {
      console.error('清理旧日志失败:', error);
    }
  }

  formatTimestamp() {
    return new Date().toISOString();
  }

  formatMessage(level, category, message, meta = {}) {
    const timestamp = this.formatTimestamp();
    const logEntry = {
      timestamp,
      level: level.toUpperCase(),
      category,
      message,
      ...meta
    };
    
    return {
      json: JSON.stringify(logEntry),
      text: `[${timestamp}] [${level.toUpperCase()}] [${category}] ${message}${
        Object.keys(meta).length > 0 ? ' ' + JSON.stringify(meta) : ''
      }`
    };
  }

  shouldLog(level) {
    return this.levels[level] <= this.levels[this.config.level];
  }

  async writeToFile(content, filename) {
    try {
      const filePath = path.join(this.config.logDir, filename);
      await fs.appendFile(filePath, content + '\n');
    } catch (error) {
      console.error('写入日志文件失败:', error);
    }
  }

  getLogFilename(category = 'app') {
    const today = new Date().toISOString().split('T')[0];
    return `${category}-${today}.log`;
  }

  async log(level, category, message, meta = {}) {
    if (!this.shouldLog(level)) return;

    const formatted = this.formatMessage(level, category, message, meta);
    
    // 控制台输出
    if (this.config.enableConsole) {
      const colors = {
        error: '\x1b[31m',   // 红色
        warn: '\x1b[33m',    // 黄色
        info: '\x1b[36m',    // 青色
        debug: '\x1b[37m'    // 白色
      };
      const reset = '\x1b[0m';
      console.log(`${colors[level] || ''}${formatted.text}${reset}`);
    }

    // 文件输出
    await this.writeToFile(formatted.json, this.getLogFilename(category));
  }

  // 便捷方法
  async error(category, message, meta = {}) {
    await this.log('error', category, message, meta);
  }

  async warn(category, message, meta = {}) {
    await this.log('warn', category, message, meta);
  }

  async info(category, message, meta = {}) {
    await this.log('info', category, message, meta);
  }

  async debug(category, message, meta = {}) {
    await this.log('debug', category, message, meta);
  }

  // 爬虫专用日志方法
  async crawler(message, meta = {}) {
    await this.info('CRAWLER', message, meta);
  }

  async scheduler(message, meta = {}) {
    await this.info('SCHEDULER', message, meta);
  }

  async newspaper(newspaperName, message, meta = {}) {
    await this.info('NEWSPAPER', message, { 
      newspaper: newspaperName, 
      ...meta 
    });
  }

  async article(newspaperName, articleTitle, message, meta = {}) {
    await this.info('ARTICLE', message, {
      newspaper: newspaperName,
      article: articleTitle,
      ...meta
    });
  }

  async performance(operation, duration, meta = {}) {
    await this.info('PERFORMANCE', `${operation} 完成`, {
      duration: `${duration}ms`,
      ...meta
    });
  }

  async statistics(stats) {
    await this.info('STATISTICS', '爬取统计', stats);
  }

  // 创建子日志器
  createChild(category) {
    return {
      error: (message, meta = {}) => this.error(category, message, meta),
      warn: (message, meta = {}) => this.warn(category, message, meta),
      info: (message, meta = {}) => this.info(category, message, meta),
      debug: (message, meta = {}) => this.debug(category, message, meta)
    };
  }

  // 监控相关日志
  async health(component, status, details = {}) {
    const level = status === 'healthy' ? 'info' : 'warn';
    await this.log(level, 'HEALTH', `${component} ${status}`, details);
  }

  async metric(name, value, unit = '', meta = {}) {
    await this.info('METRIC', `${name}: ${value}${unit}`, meta);
  }

  // 获取日志统计
  async getLogStats(days = 7) {
    try {
      const files = await fs.readdir(this.config.logDir);
      const stats = {};
      
      for (const file of files) {
        if (!file.endsWith('.log')) continue;
        
        const filePath = path.join(this.config.logDir, file);
        const content = await fs.readFile(filePath, 'utf8');
        const lines = content.split('\n').filter(line => line.trim());
        
        const category = file.split('-')[0];
        if (!stats[category]) {
          stats[category] = { total: 0, error: 0, warn: 0, info: 0 };
        }
        
        for (const line of lines) {
          try {
            const entry = JSON.parse(line);
            stats[category].total++;
            stats[category][entry.level.toLowerCase()]++;
          } catch (e) {
            // 忽略解析错误
          }
        }
      }
      
      return stats;
    } catch (error) {
      await this.error('LOGGER', '获取日志统计失败', { error: error.message });
      return {};
    }
  }
}

// 创建默认日志器实例
const logger = new Logger({
  level: 'info',
  enableConsole: true
});

export default logger;
export { Logger };
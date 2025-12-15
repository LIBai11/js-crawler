import logger from './logger.js';

class RetryHandler {
  constructor(options = {}) {
    this.config = {
      maxRetries: options.maxRetries || 3,
      baseDelay: options.baseDelay || 1000,
      maxDelay: options.maxDelay || 30000,
      backoffMultiplier: options.backoffMultiplier || 2,
      jitter: options.jitter !== false,
      retryCondition: options.retryCondition || this.defaultRetryCondition,
      onRetry: options.onRetry || this.defaultOnRetry,
      ...options
    };
  }

  defaultRetryCondition(error, attempt) {
    // 默认重试条件：网络错误、超时错误、5xx服务器错误
    const retryableErrors = [
      'ECONNRESET',
      'ECONNREFUSED', 
      'ENOTFOUND',
      'ETIMEDOUT',
      'ECONNABORTED'
    ];

    const retryableStatusCodes = [408, 429, 500, 502, 503, 504];

    if (error.code && retryableErrors.includes(error.code)) {
      return true;
    }

    if (error.response && retryableStatusCodes.includes(error.response.status)) {
      return true;
    }

    if (error.message && error.message.includes('timeout')) {
      return true;
    }

    return false;
  }

  async defaultOnRetry(error, attempt, context) {
    await logger.warn('RETRY', `重试第 ${attempt} 次`, {
      error: error.message,
      context: context?.name || 'unknown'
    });
  }

  calculateDelay(attempt) {
    let delay = this.config.baseDelay * Math.pow(this.config.backoffMultiplier, attempt - 1);
    delay = Math.min(delay, this.config.maxDelay);
    
    if (this.config.jitter) {
      delay = delay * (0.5 + Math.random() * 0.5);
    }
    
    return Math.floor(delay);
  }

  async sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async execute(operation, context = {}) {
    let lastError;
    const startTime = Date.now();

    for (let attempt = 1; attempt <= this.config.maxRetries + 1; attempt++) {
      try {
        const result = await operation();
        
        if (attempt > 1) {
          await logger.info('RETRY', `操作成功`, {
            attempts: attempt,
            totalTime: Date.now() - startTime,
            context: context.name || 'unknown'
          });
        }
        
        return result;
      } catch (error) {
        lastError = error;
        
        if (attempt > this.config.maxRetries) {
          await logger.error('RETRY', `操作最终失败`, {
            attempts: attempt - 1,
            totalTime: Date.now() - startTime,
            error: error.message,
            context: context.name || 'unknown'
          });
          throw error;
        }

        if (!this.config.retryCondition(error, attempt)) {
          await logger.error('RETRY', `不满足重试条件，立即失败`, {
            attempts: attempt - 1,
            error: error.message,
            context: context.name || 'unknown'
          });
          throw error;
        }

        await this.config.onRetry(error, attempt, context);
        
        const delay = this.calculateDelay(attempt);
        await this.sleep(delay);
      }
    }

    throw lastError;
  }

  // 便捷方法：网络请求重试
  async httpRequest(requestFn, context = {}) {
    return this.execute(requestFn, {
      name: 'HTTP_REQUEST',
      ...context
    });
  }

  // 便捷方法：文件操作重试
  async fileOperation(fileFn, context = {}) {
    const fileRetryHandler = new RetryHandler({
      ...this.config,
      maxRetries: 2,
      retryCondition: (error) => {
        const retryableFileCodes = ['EMFILE', 'ENFILE', 'EBUSY', 'EAGAIN'];
        return retryableFileCodes.includes(error.code);
      }
    });

    return fileRetryHandler.execute(fileFn, {
      name: 'FILE_OPERATION',
      ...context
    });
  }

  // 便捷方法：数据库操作重试
  async dbOperation(dbFn, context = {}) {
    const dbRetryHandler = new RetryHandler({
      ...this.config,
      maxRetries: 5,
      baseDelay: 500,
      retryCondition: (error) => {
        const retryableDbErrors = [
          'ECONNRESET',
          'ECONNREFUSED',
          'ETIMEDOUT',
          'connection timeout',
          'connection refused',
          'lock wait timeout'
        ];
        
        return retryableDbErrors.some(errType => 
          error.message && error.message.toLowerCase().includes(errType)
        );
      }
    });

    return dbRetryHandler.execute(dbFn, {
      name: 'DB_OPERATION', 
      ...context
    });
  }
}

// 创建预配置的重试处理器
const retryHandlers = {
  // 默认重试处理器
  default: new RetryHandler(),
  
  // 网络请求重试处理器
  http: new RetryHandler({
    maxRetries: 3,
    baseDelay: 2000,
    maxDelay: 10000
  }),

  // 爬虫专用重试处理器
  crawler: new RetryHandler({
    maxRetries: 2,
    baseDelay: 5000,
    maxDelay: 30000,
    retryCondition: (error, attempt) => {
      // 爬虫特定的重试条件
      const retryableMessages = [
        'timeout',
        'network',
        'connection',
        '502',
        '503',
        '504',
        'failed to fetch'
      ];
      
      const errorMessage = error.message?.toLowerCase() || '';
      return retryableMessages.some(msg => errorMessage.includes(msg));
    }
  }),

  // 文件操作重试处理器  
  file: new RetryHandler({
    maxRetries: 2,
    baseDelay: 1000,
    maxDelay: 5000,
    retryCondition: (error) => {
      const fileErrors = ['EMFILE', 'ENFILE', 'EBUSY', 'EAGAIN'];
      return fileErrors.includes(error.code);
    }
  }),

  // 快速重试处理器（用于轻量级操作）
  fast: new RetryHandler({
    maxRetries: 2,
    baseDelay: 500,
    maxDelay: 2000
  })
};

// 全局错误处理函数
async function withRetry(operation, handlerType = 'default', context = {}) {
  const handler = retryHandlers[handlerType] || retryHandlers.default;
  return handler.execute(operation, context);
}

// 错误分类工具
class ErrorClassifier {
  static classify(error) {
    const errorCode = error.code;
    const errorMessage = error.message?.toLowerCase() || '';
    const statusCode = error.response?.status;

    if (errorCode) {
      if (['ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND'].includes(errorCode)) {
        return 'NETWORK_ERROR';
      }
      if (['ETIMEDOUT', 'ECONNABORTED'].includes(errorCode)) {
        return 'TIMEOUT_ERROR';
      }
      if (['EMFILE', 'ENFILE', 'EBUSY'].includes(errorCode)) {
        return 'FILE_SYSTEM_ERROR';
      }
    }

    if (statusCode) {
      if (statusCode >= 400 && statusCode < 500) {
        return 'CLIENT_ERROR';
      }
      if (statusCode >= 500) {
        return 'SERVER_ERROR';
      }
    }

    if (errorMessage.includes('timeout')) {
      return 'TIMEOUT_ERROR';
    }
    if (errorMessage.includes('parse') || errorMessage.includes('json')) {
      return 'PARSE_ERROR';
    }
    if (errorMessage.includes('permission') || errorMessage.includes('access')) {
      return 'PERMISSION_ERROR';
    }

    return 'UNKNOWN_ERROR';
  }

  static isRetryable(error) {
    const classification = this.classify(error);
    const retryableTypes = [
      'NETWORK_ERROR',
      'TIMEOUT_ERROR', 
      'SERVER_ERROR',
      'FILE_SYSTEM_ERROR'
    ];
    
    return retryableTypes.includes(classification);
  }
}

// 并发控制重试器
class ConcurrentRetryHandler {
  constructor(concurrency = 5, retryHandler = retryHandlers.default) {
    this.concurrency = concurrency;
    this.retryHandler = retryHandler;
    this.running = 0;
    this.queue = [];
  }

  async add(operation, context = {}) {
    return new Promise((resolve, reject) => {
      this.queue.push({
        operation,
        context,
        resolve,
        reject
      });
      
      this.process();
    });
  }

  async process() {
    if (this.running >= this.concurrency || this.queue.length === 0) {
      return;
    }

    const task = this.queue.shift();
    this.running++;

    try {
      const result = await this.retryHandler.execute(task.operation, task.context);
      task.resolve(result);
    } catch (error) {
      task.reject(error);
    } finally {
      this.running--;
      this.process();
    }
  }
}

export { 
  RetryHandler, 
  retryHandlers, 
  withRetry, 
  ErrorClassifier,
  ConcurrentRetryHandler 
};
export default retryHandlers;
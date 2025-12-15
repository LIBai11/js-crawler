import fs from 'fs/promises';
import path from 'path';
import axios from 'axios';
import { dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

class ProxyManager {
  constructor(options = {}) {
    this.proxies = [];
    this.currentIndex = 0;
    this.healthCheckInterval = options.healthCheckInterval || 60000; // 1分钟
    this.healthCheckTimeout = options.healthCheckTimeout || 10000; // 10秒
    this.testUrl = options.testUrl || 'https://httpbin.org/ip';
    this.maxRetries = options.maxRetries || 3;
    this.retryDelay = options.retryDelay || 1000;
    this.proxyStats = new Map();
    this.enableRotation = options.enableRotation !== false; // 默认启用轮换
    this.enableHealthCheck = options.enableHealthCheck !== false; // 默认启用健康检查
    
    // 自动加载代理配置
    this.loadProxies();
    
    // 启动健康检查
    if (this.enableHealthCheck) {
      this.startHealthCheck();
    }
  }

  // 加载代理配置
  async loadProxies() {
    try {
      const configPath = path.join(__dirname, '..', 'proxy-config.json');
      const configData = await fs.readFile(configPath, 'utf8');
      const config = JSON.parse(configData);
      
      this.proxies = config.proxies || [];
      this.enableRotation = config.enableRotation !== false;
      this.enableHealthCheck = config.enableHealthCheck !== false;
      
      // 初始化代理统计
      this.proxies.forEach((proxy, index) => {
        this.proxyStats.set(index, {
          totalRequests: 0,
          successRequests: 0,
          failedRequests: 0,
          lastUsed: null,
          isHealthy: true,
          lastHealthCheck: null,
          responseTime: null
        });
      });
      
      console.log(`加载了 ${this.proxies.length} 个代理配置`);
      
      if (this.proxies.length > 0 && this.enableHealthCheck) {
        // 立即进行一次健康检查
        await this.checkAllProxiesHealth();
      }
      
    } catch (error) {
      console.log('未找到代理配置文件或加载失败，将不使用代理:', error.message);
      this.proxies = [];
    }
  }

  // 保存代理配置
  async saveProxies() {
    try {
      const configPath = path.join(__dirname, '..', 'proxy-config.json');
      const config = {
        proxies: this.proxies,
        enableRotation: this.enableRotation,
        enableHealthCheck: this.enableHealthCheck,
        lastUpdated: new Date().toISOString()
      };
      
      await fs.writeFile(configPath, JSON.stringify(config, null, 2), 'utf8');
      console.log('代理配置已保存');
    } catch (error) {
      console.error('保存代理配置失败:', error);
    }
  }

  // 添加代理
  addProxy(proxy) {
    const index = this.proxies.length;
    this.proxies.push(proxy);
    this.proxyStats.set(index, {
      totalRequests: 0,
      successRequests: 0,
      failedRequests: 0,
      lastUsed: null,
      isHealthy: true,
      lastHealthCheck: null,
      responseTime: null
    });
    console.log(`添加代理: ${proxy.type || 'http'}://${proxy.host}:${proxy.port}`);
  }

  // 移除代理
  removeProxy(index) {
    if (index >= 0 && index < this.proxies.length) {
      const proxy = this.proxies[index];
      this.proxies.splice(index, 1);
      this.proxyStats.delete(index);
      
      // 重新映射统计数据
      const newStats = new Map();
      this.proxyStats.forEach((stats, oldIndex) => {
        const newIndex = oldIndex > index ? oldIndex - 1 : oldIndex;
        if (newIndex >= 0) {
          newStats.set(newIndex, stats);
        }
      });
      this.proxyStats = newStats;
      
      // 调整当前索引
      if (this.currentIndex >= this.proxies.length) {
        this.currentIndex = 0;
      }
      
      console.log(`移除代理: ${proxy.type || 'http'}://${proxy.host}:${proxy.port}`);
    }
  }

  // 获取当前代理
  getCurrentProxy() {
    if (this.proxies.length === 0) {
      return null;
    }

    // 如果启用轮换
    if (this.enableRotation) {
      return this.getNextHealthyProxy();
    } else {
      // 使用第一个健康的代理
      for (let i = 0; i < this.proxies.length; i++) {
        const stats = this.proxyStats.get(i);
        if (stats.isHealthy) {
          return this.proxies[i];
        }
      }
      // 如果没有健康的代理，返回第一个
      return this.proxies[0];
    }
  }

  // 获取下一个健康的代理
  getNextHealthyProxy() {
    if (this.proxies.length === 0) {
      return null;
    }

    let attempts = 0;
    const maxAttempts = this.proxies.length;

    while (attempts < maxAttempts) {
      const proxy = this.proxies[this.currentIndex];
      const stats = this.proxyStats.get(this.currentIndex);

      // 移动到下一个代理
      this.currentIndex = (this.currentIndex + 1) % this.proxies.length;
      attempts++;

      // 如果代理健康或者没有启用健康检查，返回该代理
      if (!this.enableHealthCheck || stats.isHealthy) {
        return proxy;
      }
    }

    // 如果所有代理都不健康，返回第一个
    this.currentIndex = 0;
    return this.proxies[0];
  }

  // 记录请求统计
  recordRequest(proxyIndex, success, responseTime = null) {
    const stats = this.proxyStats.get(proxyIndex);
    if (stats) {
      stats.totalRequests++;
      stats.lastUsed = new Date().toISOString();
      
      if (success) {
        stats.successRequests++;
        if (responseTime !== null) {
          stats.responseTime = responseTime;
        }
      } else {
        stats.failedRequests++;
      }
    }
  }

  // 单个代理健康检查
  async checkProxyHealth(proxy, index) {
    const stats = this.proxyStats.get(index);
    const startTime = Date.now();
    
    try {
      const axiosConfig = {
        timeout: this.healthCheckTimeout,
        proxy: {
          host: proxy.host,
          port: proxy.port,
          protocol: proxy.type || 'http'
        }
      };

      // 如果有认证信息
      if (proxy.auth) {
        axiosConfig.proxy.auth = {
          username: proxy.auth.username,
          password: proxy.auth.password
        };
      }

      const response = await axios.get(this.testUrl, axiosConfig);
      const responseTime = Date.now() - startTime;
      
      stats.isHealthy = response.status === 200;
      stats.lastHealthCheck = new Date().toISOString();
      stats.responseTime = responseTime;
      
      console.log(`代理健康检查成功: ${proxy.type || 'http'}://${proxy.host}:${proxy.port} (${responseTime}ms)`);
      return true;
      
    } catch (error) {
      stats.isHealthy = false;
      stats.lastHealthCheck = new Date().toISOString();
      stats.responseTime = null;
      
      console.log(`代理健康检查失败: ${proxy.type || 'http'}://${proxy.host}:${proxy.port} - ${error.message}`);
      return false;
    }
  }

  // 检查所有代理的健康状态
  async checkAllProxiesHealth() {
    if (this.proxies.length === 0) {
      return;
    }

    console.log('开始代理健康检查...');
    const promises = this.proxies.map((proxy, index) => 
      this.checkProxyHealth(proxy, index)
    );

    const results = await Promise.allSettled(promises);
    const healthyCount = results.filter(result => 
      result.status === 'fulfilled' && result.value
    ).length;

    console.log(`代理健康检查完成: ${healthyCount}/${this.proxies.length} 个代理可用`);
  }

  // 启动定时健康检查
  startHealthCheck() {
    if (this.healthCheckTimer) {
      clearInterval(this.healthCheckTimer);
    }

    this.healthCheckTimer = setInterval(() => {
      this.checkAllProxiesHealth();
    }, this.healthCheckInterval);

    console.log(`代理健康检查已启动，间隔: ${this.healthCheckInterval}ms`);
  }

  // 停止健康检查
  stopHealthCheck() {
    if (this.healthCheckTimer) {
      clearInterval(this.healthCheckTimer);
      this.healthCheckTimer = null;
      console.log('代理健康检查已停止');
    }
  }

  // 获取代理统计信息
  getProxyStats() {
    const stats = [];
    
    this.proxies.forEach((proxy, index) => {
      const proxyStats = this.proxyStats.get(index);
      stats.push({
        index,
        proxy: `${proxy.type || 'http'}://${proxy.host}:${proxy.port}`,
        ...proxyStats,
        successRate: proxyStats.totalRequests > 0 
          ? (proxyStats.successRequests / proxyStats.totalRequests * 100).toFixed(2) + '%'
          : '0%'
      });
    });

    return stats;
  }

  // 打印代理状态
  printStatus() {
    console.log('\n=== 代理状态 ===');
    console.log(`总代理数: ${this.proxies.length}`);
    console.log(`轮换启用: ${this.enableRotation ? '是' : '否'}`);
    console.log(`健康检查启用: ${this.enableHealthCheck ? '是' : '否'}`);
    
    if (this.proxies.length > 0) {
      console.log('\n代理详情:');
      const stats = this.getProxyStats();
      stats.forEach((stat, index) => {
        const status = stat.isHealthy ? '✅' : '❌';
        console.log(`${index + 1}. ${status} ${stat.proxy} - 成功率: ${stat.successRate} (${stat.successRequests}/${stat.totalRequests})`);
        if (stat.responseTime) {
          console.log(`   响应时间: ${stat.responseTime}ms, 最后使用: ${stat.lastUsed || '未使用'}`);
        }
      });
    }
    console.log('================\n');
  }

  // 创建axios代理配置
  createAxiosProxyConfig() {
    const proxy = this.getCurrentProxy();
    if (!proxy) {
      return null;
    }

    const config = {
      host: proxy.host,
      port: proxy.port,
      protocol: proxy.type || 'http'
    };

    // 添加认证信息
    if (proxy.auth) {
      config.auth = {
        username: proxy.auth.username,
        password: proxy.auth.password
      };
    }

    return config;
  }

  // 获取当前代理索引
  getProxyIndex(proxy) {
    return this.proxies.findIndex(p => 
      p.host === proxy.host && p.port === proxy.port
    );
  }

  // 清理资源
  destroy() {
    this.stopHealthCheck();
    this.proxies = [];
    this.proxyStats.clear();
    console.log('代理管理器已清理');
  }
}

export default ProxyManager;
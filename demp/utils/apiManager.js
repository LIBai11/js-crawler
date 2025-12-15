import OpenAI from 'openai';
import { ProxyAgent } from 'undici';
import axios from 'axios';

/**
 * API管理工具类
 * 统一管理Jina API和OpenAI API的调用
 */
class ApiManager {
    constructor(config = {}) {
        // 默认配置
        this.config = {
            // OpenAI配置
            openai: {
                apiKey: 'c6b58699-3fd3-4497-9aee-ad18e920c24d',
                baseURL: "https://ark.cn-beijing.volces.com/api/v3",
                model: "doubao-seed-1-6-250615",
            },
            // Jina API配置
            jina: {
                // apiKey: 'jina_fe761da51a5a46e78645a40f1f303858Mo6vgxwwqM7uy5V48TH929kjllwV',
                baseURL: 'https://r.jina.ai',
                returnFormat: 'html',
                timeout: 60000
            },
            // 代理配置
            proxy: {
                url: 'http://127.0.0.1:7890',
                enabled: true
            },
            // 请求配置
            request: {
                timeout: 30000,
                maxRetries: 3,
                retryDelay: 2000,
                userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
            }
        };

        // 合并用户配置
        this.config = this.mergeConfig(this.config, config);

        // 初始化OpenAI客户端
        this.initOpenAI();

        // 初始化代理配置
        this.initProxy();

        // console.log('🔧 API管理器初始化完成');
        // console.log(`  🤖 OpenAI: ${this.config.openai.baseURL}`);
        // console.log(`  🌐 Jina: ${this.config.jina.baseURL}`);
        // console.log(`  🔌 代理: ${this.config.proxy.enabled ? this.config.proxy.url : '禁用'}`);
    }

    /**
     * 合并配置对象
     */
    mergeConfig(defaultConfig, userConfig) {
        const merged = { ...defaultConfig };

        for (const key in userConfig) {
            if (typeof userConfig[key] === 'object' && userConfig[key] !== null) {
                merged[key] = this.mergeConfig(merged[key] || {}, userConfig[key]);
            } else {
                merged[key] = userConfig[key];
            }
        }

        return merged;
    }

    /**
     * 初始化OpenAI客户端
     */
    initOpenAI() {
        try {
            const openaiConfig = {
                apiKey: this.config.openai.apiKey,
                baseURL: this.config.openai.baseURL
            };

            // 如果启用代理，添加代理配置
            if (this.config.proxy.enabled) {
                const proxyAgent = new ProxyAgent(this.config.proxy.url);
                openaiConfig.fetchOptions = {
                    dispatcher: proxyAgent
                };
            }

            this.openai = new OpenAI(openaiConfig);
            // console.log('✅ OpenAI客户端初始化成功');
        } catch (error) {
            console.error('❌ OpenAI客户端初始化失败:', error.message);
            this.openai = null;
        }
    }

    /**
     * 初始化代理配置
     */
    initProxy() {
        if (this.config.proxy.enabled) {
            try {
                const proxyUrl = new URL(this.config.proxy.url);
                this.axiosProxy = {
                    host: proxyUrl.hostname,
                    port: parseInt(proxyUrl.port),
                    protocol: proxyUrl.protocol.replace(':', '')
                };
                // console.log('✅ 代理配置初始化成功');
            } catch (error) {
                console.error('❌ 代理配置初始化失败:', error.message);
                this.axiosProxy = null;
            }
        } else {
            this.axiosProxy = null;
        }
    }

    /**
     * 调用OpenAI API
     * @param {string} prompt - 提示词
     * @param {string} model - 模型名称（可选）
     * @param {object} options - 其他选项
     * @returns {Promise<object>} 返回结果
     */
    async callOpenAI(prompt, model = null, options = {}) {
        if (!this.openai) {
            throw new Error('OpenAI客户端未初始化');
        }

        const modelName = model || this.config.openai.model;
        const messages = [{ role: "user", content: prompt }];

        const requestOptions = {
            model: modelName,
            messages: messages,
        };

        try {
            // console.log(`🤖 调用OpenAI API (${modelName})...`);
            const response = await this.openai.chat.completions.create(requestOptions);

            const result = {
                success: true,
                content: response.choices[0].message.content,
                model: modelName,
                tokens: {
                    total: response.usage.total_tokens,
                    prompt: response.usage.prompt_tokens,
                    completion: response.usage.completion_tokens
                },
                timestamp: new Date().toISOString()
            };

            // console.log(`✅ OpenAI API调用成功 (${result.tokens.total} tokens)`);
            return result;

        } catch (error) {
            console.error('❌ OpenAI API调用失败:', error.message);
            return {
                success: false,
                error: error.message,
                timestamp: new Date().toISOString()
            };
        }
    }

    /**
     * 调用Jina API获取网页内容
     * @param {string} url - 目标URL
     * @param {object} options - 选项
     * @returns {Promise<object>} 返回结果
     */
    async callJina(url, options = {}) {
        const jinaUrl = `${this.config.jina.baseURL}/${url}`;
        const headers = {
            'Authorization': this.config.jina.apiKey ? `Bearer ${this.config.jina.apiKey}` : undefined,
            'X-Return-Format': options.returnFormat || this.config.jina.returnFormat,
            'User-Agent': this.config.request.userAgent
        };

        // 添加自定义headers
        if (options.headers) {
            Object.assign(headers, options.headers);
        }

        const requestConfig = {
            timeout: options.timeout || this.config.request.timeout,
            headers: headers,
            responseType: 'arraybuffer' // 返回原始二进制数据
        };

        // 如果启用代理，添加代理配置
        if (this.axiosProxy) {
            // requestConfig.proxy = this.axiosProxy;
        }

        let lastError = null;

        for (let retry = 0; retry < this.config.request.maxRetries; retry++) {
            try {
                // console.log(`🌐 调用Jina API: ${url}${retry > 0 ? ` (重试 ${retry + 1}/${this.config.request.maxRetries})` : ''}`);

                const response = await axios.get(jinaUrl, requestConfig);

                const result = {
                    success: true,
                    url: url,
                    content: response.data, // 原始二进制数据
                    status: response.status,
                    headers: response.headers,
                    timestamp: new Date().toISOString()
                };

                // console.log(`✅ Jina API调用成功 (${response.status})`);
                return result;

            } catch (error) {
                lastError = error;
                console.error(`❌ Jina API调用失败 (尝试 ${retry + 1}/${this.config.request.maxRetries}):`, error.message);

                // 如果不是最后一次重试，等待后继续
                if (retry < this.config.request.maxRetries - 1) {
                    const delay = this.config.request.retryDelay * (retry + 1);
                    console.log(`⏳ 等待 ${delay}ms 后重试...`);
                    await new Promise(resolve => setTimeout(resolve, delay));
                }
            }
        }

        // 所有重试都失败了
        return {
            success: false,
            url: url,
            error: lastError ? lastError.message : '未知错误',
            timestamp: new Date().toISOString()
        };
    }

    /**
     * 批量调用OpenAI API（带并发控制）
     * @param {Array} prompts - 提示词数组
     * @param {number} concurrency - 并发数
     * @param {string} model - 模型名称
     * @returns {Promise<Array>} 返回结果数组
     */
    async batchCallOpenAI(prompts, concurrency = 5, model = null) {
        // console.log(`🚀 批量调用OpenAI API: ${prompts.length}个请求，并发数: ${concurrency}`);

        const results = [];
        const modelName = model || this.config.openai.model;

        for (let i = 0; i < prompts.length; i += concurrency) {
            const batch = prompts.slice(i, i + concurrency);
            console.log(`📦 处理批次 ${Math.floor(i / concurrency) + 1}/${Math.ceil(prompts.length / concurrency)} (${batch.length}个请求)`);

            const batchPromises = batch.map(prompt => this.callOpenAI(prompt, modelName));
            const batchResults = await Promise.all(batchPromises);
            results.push(...batchResults);

            // 批次间暂停
            if (i + concurrency < prompts.length) {
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
        }

        const successCount = results.filter(r => r.success).length;
        console.log(`✅ 批量调用完成: ${successCount}/${results.length} 成功`);

        return results;
    }

    /**
     * 批量调用Jina API（带并发控制）
     * @param {Array} urls - URL数组
     * @param {number} concurrency - 并发数
     * @param {object} options - 选项
     * @returns {Promise<Array>} 返回结果数组
     */
    async batchCallJina(urls, concurrency = 3, options = {}) {
        // console.log(`🚀 批量调用Jina API: ${urls.length}个URL，并发数: ${concurrency}`);

        const results = [];

        for (let i = 0; i < urls.length; i += concurrency) {
            const batch = urls.slice(i, i + concurrency);
            console.log(`📦 处理批次 ${Math.floor(i / concurrency) + 1}/${Math.ceil(urls.length / concurrency)} (${batch.length}个URL)`);

            const batchPromises = batch.map(url => this.callJina(url, options));
            const batchResults = await Promise.all(batchPromises);
            results.push(...batchResults);

            // 批次间暂停
            if (i + concurrency < urls.length) {
                await new Promise(resolve => setTimeout(resolve, 2000));
            }
        }

        const successCount = results.filter(r => r.success).length;
        console.log(`✅ 批量调用完成: ${successCount}/${results.length} 成功`);

        return results;
    }

    /**
     * 获取API使用统计
     * @returns {object} 统计信息
     */
    getStats() {
        return {
            openai: {
                configured: !!this.openai,
                baseURL: this.config.openai.baseURL,
                model: this.config.openai.model
            },
            jina: {
                configured: true,
                baseURL: this.config.jina.baseURL,
                returnFormat: this.config.jina.returnFormat
            },
            proxy: {
                enabled: this.config.proxy.enabled,
                url: this.config.proxy.url,
                configured: !!this.axiosProxy
            },
            request: {
                timeout: this.config.request.timeout,
                maxRetries: this.config.request.maxRetries,
                retryDelay: this.config.request.retryDelay
            }
        };
    }

    /**
     * 更新配置
     * @param {object} newConfig - 新配置
     */
    updateConfig(newConfig) {
        this.config = this.mergeConfig(this.config, newConfig);

        // 重新初始化相关组件
        if (newConfig.openai) {
            this.initOpenAI();
        }
        if (newConfig.proxy) {
            this.initProxy();
        }

        console.log('✅ 配置更新完成');
    }
}

export default ApiManager;

/**
 * 配置化新闻爬虫 - JavaScript版本
 * 支持多个新闻网站的统一爬取
 */

import axios from 'axios';
import * as cheerio from 'cheerio';
import https from 'https';
import { spawn } from 'child_process';
import iconv from 'iconv-lite';
import crypto from 'crypto';
import { DEFAULT_CONFIG, getNewspaperConfig } from './config.js';

export class NewspaperCrawler {
    constructor(newspaperName) {
        this.newspaperName = newspaperName;
        this.config = getNewspaperConfig(newspaperName);

        if (!this.config) {
            throw new Error(`不支持的报纸: ${newspaperName}`);
        }

        // 设置请求头
        this.headers = { ...DEFAULT_CONFIG.headers };

        // 设置代理
        this.proxies = null;
        if (DEFAULT_CONFIG.proxy.enabled) {
            this.proxies = {};
            if (DEFAULT_CONFIG.proxy.http) {
                this.proxies.http = DEFAULT_CONFIG.proxy.http;
            }
            if (DEFAULT_CONFIG.proxy.https) {
                this.proxies.https = DEFAULT_CONFIG.proxy.https;
            }
        }

        // 创建axios实例
        const axiosConfig = {
            timeout: DEFAULT_CONFIG.timeout,
            headers: this.headers,
            httpsAgent: new https.Agent({
                rejectUnauthorized: false, // 忽略SSL证书验证
                secureProtocol: 'TLSv1_2_method'
            })
        };

        // 应用代理配置
        if (this.proxies) {
            if (this.proxies.http) {
                axiosConfig.proxy = {
                    protocol: 'http',
                    host: this.proxies.http.replace(/^https?:\/\//, '').split(':')[0],
                    port: parseInt(this.proxies.http.split(':').pop()) || 1080
                };
            }
        }

        this.axiosInstance = axios.create(axiosConfig);
    }

    /**
     * 专门为中国消费者报等SSL有问题的网站设计的访问方法
     */
    async fetchUrlWithCcnFallback(url, maxRetries = 3) {
        if (!url.includes('ccn.com.cn')) {
            return await this.fetchUrl(url, maxRetries);
        }

        const methods = [
            () => this.tryCcnWithCurl(url),
            () => this.tryCcnWithAxios(url),
            () => this.tryCcnWithHttpFallback(url)
        ];

        for (const method of methods) {
            try {
                const result = await method();
                if (result) {
                    return result;
                }
            } catch (error) {
                console.log(`${method.name} 失败: ${error.message}`);
                continue;
            }
        }

        console.log(`所有方法都失败，无法访问: ${url}`);
        return null;
    }

    /**
     * 使用curl命令访问（如果系统支持）
     */
    async tryCcnWithCurl(url) {
        return new Promise((resolve) => {
            try {
                const curl = spawn('curl', [
                    '-k', '--connect-timeout', '10', '--max-time', '30',
                    '--user-agent', this.headers['User-Agent'] || '',
                    '--header', 'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                    '--header', 'Accept-Language: zh-CN,zh;q=0.9',
                    url
                ]);

                let data = '';
                curl.stdout.on('data', (chunk) => {
                    data += chunk;
                });

                curl.on('close', (code) => {
                    if (code === 0 && data) {
                        resolve(data);
                    } else {
                        resolve(null);
                    }
                });

                curl.on('error', () => {
                    resolve(null);
                });

                // 30秒超时
                setTimeout(() => {
                    curl.kill();
                    resolve(null);
                }, 30000);

            } catch (error) {
                resolve(null);
            }
        });
    }

    /**
     * 使用axios但完全禁用SSL验证
     */
    async tryCcnWithAxios(url) {
        try {
            const httpsAgent = new https.Agent({
                rejectUnauthorized: false,
                checkServerIdentity: () => undefined,
                secureProtocol: 'TLSv1_2_method'
            });

            const response = await axios.get(url, {
                timeout: 15000,
                headers: this.headers,
                httpsAgent,
                validateStatus: () => true
            });

            if (response.status === 200 && response.data) {
                return response.data;
            }
        } catch (error) {
            // 忽略错误，尝试下一个方法
        }
        return null;
    }

    /**
     * 尝试HTTP fallback
     */
    async tryCcnWithHttpFallback(url) {
        if (url.startsWith('https://')) {
            const httpUrl = url.replace('https://', 'http://');
            try {
                const response = await axios.get(httpUrl, {
                    timeout: 15000,
                    headers: this.headers,
                    validateStatus: () => true
                });

                if (response.status === 200 && response.data) {
                    return response.data;
                }
            } catch (error) {
                // 忽略错误
            }
        }
        return null;
    }

    /**
     * 访问URL并返回网页内容
     */
    async fetchUrl(url, maxRetries = 3) {
        for (let attempt = 0; attempt < maxRetries; attempt++) {
            try {
                // 动态轮换User-Agent
                const enhancedHeaders = { ...this.headers };
                if (DEFAULT_CONFIG.userAgentPool && DEFAULT_CONFIG.userAgentPool.length > 0) {
                    const randomUA = DEFAULT_CONFIG.userAgentPool[
                        Math.floor(Math.random() * DEFAULT_CONFIG.userAgentPool.length)
                    ];
                    enhancedHeaders['User-Agent'] = randomUA;
                }

                // 添加随机延迟
                const delay = Math.random() * 1500 + 500; // 0.5-2秒
                await new Promise(resolve => setTimeout(resolve, delay));

                // 检查是否需要特殊编码处理
                const requestConfig = {
                    headers: enhancedHeaders,
                    validateStatus: (status) => status < 500 // 接受4xx状态码
                };

                // 如果配置了特殊编码，需要获取原始buffer
                if (this.config.encoding && this.config.encoding.toLowerCase() !== 'utf-8') {
                    requestConfig.responseType = 'arraybuffer';
                }

                const response = await this.axiosInstance.get(url, requestConfig);

                if (response.status === 200 && response.data) {
                    console.log(`成功访问: ${url}`);
                    
                    // 处理编码转换
                    if (this.config.encoding && this.config.encoding.toLowerCase() !== 'utf-8') {
                        const buffer = Buffer.from(response.data);
                        const decodedData = iconv.decode(buffer, this.config.encoding);
                        return decodedData;
                    }
                    
                    return response.data;
                }

            } catch (error) {
                console.log(`访问URL失败 (尝试 ${attempt + 1}/${maxRetries}): ${url}, 错误: ${error.message}`);

                if (attempt < maxRetries - 1) {
                    const retryDelay = Math.random() * 100; // 2-5秒
                    console.log(`等待 ${(retryDelay / 1000).toFixed(1)} 秒后重试...`);
                    await new Promise(resolve => setTimeout(resolve, retryDelay));
                }
            }
        }

        return null;
    }

    /**
     * 获取当天报纸的各版面链接列表
     */
    async getPageList(year, month, day) {
        // 对于需要检查可用性的报纸（中国社会报），先检查当天是否有报纸
        if (this.config.checkAvailability) {
            const isAvailable = await this.checkNewspaperAvailability(year, month, day);
            if (!isAvailable) {
                console.log(`${this.newspaperName} ${year}-${month}-${day} 当天没有报纸`);
                return [];
            }
        }

        // 对于解放军报，使用API模式
        if (this.newspaperName === "解放军报") {
            return await this.getJfjbPageList(year, month, day);
        }

        // 对于中国文化报，使用自定义API模式
        if (this.newspaperName === "中国文化报") {
            return await this.getZgwhbPageList(year, month, day);
        }

        // 对于经济观察报，使用API模式
        if (this.newspaperName === "经济观察报") {
            return await this.getEeoPageList(year, month, day);
        }

        // 对于中国纪检监察报，使用API模式
        if (this.newspaperName === "中国纪检监察报") {
            return await this.getJjjcbPageList(year, month, day);
        }

        // 对于科技日报，使用API模式
        if (this.newspaperName === "科技日报") {
            return await this.getKjrbPageList(year, month, day);
        }

        // 对于中国组织人事报，使用自定义API模式
        if (this.newspaperName === "中国组织人事报") {
            return await this.getZzrsbPageList(year, month, day);
        }

        // 对于解放日报，使用自定义API模式
        if (this.newspaperName === "解放日报") {
            return await this.getJfrbPageList(year, month, day);
        }

        // 对于中国财经报，使用自定义API模式
        if (this.newspaperName === "中国财经报") {
            return await this.getCjrbPageList(year, month, day);
        }

        // 对于人民政协报，使用自定义API模式
        if (this.newspaperName === "人民政协报") {
            return await this.getRmzxbPageList(year, month, day);
        }

        // 对于深圳特区数字报，没有版面列表页，直接生成版面URL
        if (this.newspaperName === "深圳特区数字报") {
            return await this.getSztqbPageList(year, month, day);
        }

        // 对于工人日报，使用特殊的版面解析
        if (this.newspaperName === "工人日报") {
            return await this.getGrrbPageList(year, month, day);
        }


        // 对于直接文章模式（新华每日电讯），直接返回文章链接
        if (this.config.directArticleMode) {
            return await this.getDirectArticleList(year, month, day);
        }

        // 对于中国社会报，使用特殊的重定向解析
        if (this.newspaperName === "中国社会报") {
            return await this.getZgshbPageList(year, month, day);
        }

        // 对于检察日报，使用特殊的版面解析
        if (this.newspaperName === "检察日报") {
            return await this.getJcrbPageList(year, month, day);
        }

        // 对于混合布局的网站（南方日报），使用特殊处理
        if (this.config.mixedLayout) {
            return await this.getMixedLayoutData(year, month, day);
        }
        // 根据配置格式化URL
        let url;
        if (this.config.dateFormat === "YYYY-MM-DD") {
            url = this.config.urlTitle.replace(/%s/g, (match, offset, string) => {
                const parts = [year, month, day];
                const index = (string.substring(0, offset).match(/%s/g) || []).length;
                return parts[index] || match;
            });
        } else { // YYYYMMDD
            url = this.config.urlTitle.replace(/%s/g, (match, offset, string) => {
                const parts = [year, month, day];
                const index = (string.substring(0, offset).match(/%s/g) || []).length;
                return parts[index] || match;
            });
        }

        // 对于中国消费者报，使用专门的SSL处理方法
        let html;
        if (this.newspaperName === "中国消费者报") {
            html = await this.fetchUrlWithCcnFallback(url);
        } else {
            html = await this.fetchUrl(url);
        }

        if (!html) {
            return [];
        }

        const $ = cheerio.load(html);
        const selectors = this.config.selectors;
        let pageList = [];

        // 尝试主要的页面列表容器
        const pageListContainer = selectors.pageListContainer;

        if (pageListContainer) {
            let containerElement;
            if (pageListContainer.id) {
                containerElement = $(`#${pageListContainer.id}`);
            } else if (pageListContainer.class) {
                if (this.newspaperName === "中国教育报") {
                    pageList = $(`.${pageListContainer.class}`).toArray();
                } else {
                    containerElement = $(`.${pageListContainer.class}`);
                }
            }

            if (containerElement && containerElement.length > 0) {
                if (selectors.pageListItems === 'li') {
                    pageList = containerElement.find('li').toArray();
                } else if (selectors.pageListItems === 'a') {
                    pageList = containerElement.find('a[href]').toArray();
                } else {
                    pageList = containerElement.find('div').toArray();
                }
            }
        } else {
            // 对于没有容器的报纸，直接查找链接
            if (this.newspaperName === "中国妇女报") {
                pageList = $('a[href*="node_"]').toArray();
            } else if (this.newspaperName === "中国消费者报") {
                pageList = $(selectors.pageListItems).toArray();
            } else if (this.newspaperName === "工人日报") {
                pageList = $('a[href*="/page.html"]').toArray();
            } else if (this.newspaperName === "中国社会报") {
                pageList = $('a[href*="/A"]').toArray();
            } else if (selectors.pageListItems) {
                pageList = $(selectors.pageListItems).toArray();
            } else {
                pageList = [];
            }
        }

        // 如果没找到，尝试备用选择器
        if (pageList.length === 0 && selectors.pageListFallback) {
            const fallbackContainer = $(`.${selectors.pageListFallback.class}`);
            if (fallbackContainer.length > 0) {
                pageList = fallbackContainer.find('div').toArray();
            }
        }

        const linkList = [];
        for (const page of pageList) {
            try {
                let link = '';

                // 查找链接
                if ($(page).is('a')) {
                    link = $(page).attr('href') || '';
                } else {
                    const linkElement = $(page).find('a[href]').first();
                    if (linkElement.length > 0) {
                        link = linkElement.attr('href') || '';
                    } else {
                        continue;
                    }
                }

                // 处理不同类型的版面链接
                const urlKeywords = this.config.urlKeywords || '';
                if (link.includes('node_') ||
                    (urlKeywords && link.includes(urlKeywords)) ||
                    link.endsWith('.htm') ||
                    link.endsWith('.html')) {

                    // 跳过协议相对URL和外部链接
                    if (link.startsWith('//') || link.includes('www.gmw.cn/map') || link.includes('about.gmw.cn')) {
                        continue;
                    }

                    let fullUrl;
                    if (link.startsWith('http')) {
                        fullUrl = link;
                    } else {
                        // 特殊URL拼接处理
                        if (this.newspaperName === "中国消费者报") {
                            fullUrl = this.config.urlLink.replace('%s', link);
                        } else if (this.newspaperName === "中国经济导报") {
                            // 中国经济导报特殊处理：link格式为 "01/default.htm"，需要提取版面号
                            const pageMatch = link.match(/^(\d+)\/default\.htm$/);
                            if (pageMatch) {
                                const pageId = pageMatch[1];
                                fullUrl = this.config.urlLink.replace(/%s/g, (match, offset, string) => {
                                    const parts = [year, month, day, pageId + '/default.htm'];
                                    const index = (string.substring(0, offset).match(/%s/g) || []).length;
                                    return parts[index] || match;
                                });
                            } else {
                                // 如果不匹配预期格式，使用原始link
                                fullUrl = this.config.urlLink.replace(/%s/g, (match, offset, string) => {
                                    const parts = [year, month, day, link];
                                    const index = (string.substring(0, offset).match(/%s/g) || []).length;
                                    return parts[index] || match;
                                });
                            }
                        } else if (this.newspaperName === "文摘报" && link.startsWith('./')) {
                            // 文摘报处理以./开头的相对路径
                            const cleanLink = link.substring(2);
                            fullUrl = this.config.urlLink.replace(/%s/g, (match, offset, string) => {
                                const parts = [year, month, day, cleanLink];
                                const index = (string.substring(0, offset).match(/%s/g) || []).length;
                                return parts[index] || match;
                            });
                        } else if (this.newspaperName === "中华读书报" && link.startsWith('./')) {
                            // 中华读书报处理以./开头的相对路径
                            const cleanLink = link.substring(2);
                            fullUrl = this.config.urlLink.replace(/%s/g, (match, offset, string) => {
                                const parts = [year, month, day, cleanLink];
                                const index = (string.substring(0, offset).match(/%s/g) || []).length;
                                return parts[index] || match;
                            });
                        } else {
                            // 其他报纸使用标准逻辑
                            fullUrl = this.config.urlLink.replace(/%s/g, (match, offset, string) => {
                                const parts = [year, month, day, link];
                                const index = (string.substring(0, offset).match(/%s/g) || []).length;
                                return parts[index] || match;
                            });
                        }
                    }
                    linkList.push(fullUrl);
                }
            } catch (error) {
                console.log(`解析页面链接失败: ${error.message}`);
                continue;
            }
        }

        return linkList;
    }

    /**
     * 获取指定版面的文章列表
     */
    async getTitleList(year, month, day, pageUrl) {
        // 对于解放军报，使用API模式
        if (this.newspaperName === "解放军报") {
            return await this.getJfjbTitleList(year, month, day);
        }

        // 对于经济观察报，使用API模式
        if (this.newspaperName === "经济观察报") {
            return await this.getEeoTitleList(year, month, day);
        }

        // 对于中国纪检监察报，使用API模式
        if (this.newspaperName === "中国纪检监察报") {
            return await this.getJjjcbTitleList(year, month, day, pageUrl);
        }

        // 对于科技日报，使用API模式
        if (this.newspaperName === "科技日报") {
            return await this.getKjrbTitleList(year, month, day, pageUrl);
        }

        // 对于中国组织人事报，使用自定义API模式
        if (this.newspaperName === "中国组织人事报") {
            return await this.getZzrsbTitleList(year, month, day, pageUrl);
        }

        // 对于解放日报，使用自定义API模式
        if (this.newspaperName === "解放日报") {
            return await this.getJfrbTitleList(year, month, day, pageUrl);
        }

        // 对于中国财经报，使用自定义API模式
        if (this.newspaperName === "中国财经报") {
            return await this.getCjrbTitleList(year, month, day, pageUrl);
        }

        // 对于人民政协报，使用自定义API模式
        if (this.newspaperName === "人民政协报") {
            return await this.getRmzxbTitleList(year, month, day, pageUrl);
        }

        // 对于深圳特区数字报，使用特殊的文章链接处理
        if (this.newspaperName === "深圳特区数字报") {
            return await this.getSztqbTitleList(year, month, day, pageUrl);
        }

        // 对于中国改革报，使用特殊的文章链接处理
        if (this.newspaperName === "中国改革报") {
            return await this.getCfgwTitleList(year, month, day, pageUrl);
        }

        // 对于直接文章模式，pageUrl实际上就是文章URL，直接返回
        if (this.config.directArticleMode) {
            return [pageUrl];
        }

        // 对于中国社会报，需要解析版面页面中的文章链接
        if (this.newspaperName === "中国社会报") {
            return await this.getZgshbTitleList(year, month, day, pageUrl);
        }

        // 对于检察日报，需要解析版面页面中的文章链接
        if (this.newspaperName === "检察日报") {
            console.log('========检察日报=========')
            return await this.getJcrbTitleList(year, month, day, pageUrl);
        }

        // 对于中国文化报，pageUrl就是文章URL，直接返回
        if (this.newspaperName === "中国文化报") {
            return [pageUrl];
        }

        // 对于中国经济导报，需要解析版面页面中的文章链接
        if (this.newspaperName === "中国经济导报") {
            return await this.getCehTitleList(year, month, day, pageUrl);
        }

        // 对于中国消费者报，使用专门的SSL处理方法
        let html;
        if (this.newspaperName === "中国消费者报") {
            html = await this.fetchUrlWithCcnFallback(pageUrl);
        } else {
            html = await this.fetchUrl(pageUrl);
        }

        if (!html) {
            return [];
        }

        const $ = cheerio.load(html);
        const selectors = this.config.selectors;
        let titleList = [];

        // 查找文章列表容器
        const titleListContainer = selectors.titleListContainer;

        if (titleListContainer) {
            let containerElement;
            if (titleListContainer.id) {
                containerElement = $(`#${titleListContainer.id}`);
            } else if (titleListContainer.class) {
                containerElement = $(`.${titleListContainer.class}`);
            }

            if (containerElement && containerElement.length > 0) {
                titleList = containerElement.find(selectors.titleListItems).toArray();
            }
        } else {
            // 直接查找文章链接
            titleList = $(selectors.titleListItems).toArray();
        }

        // 如果没找到，尝试备用选择器
        if (titleList.length === 0 && selectors.titleListFallback) {
            const fallbackContainer = $(`.${selectors.titleListFallback.class}`);
            if (fallbackContainer.length > 0) {
                titleList = fallbackContainer.find(selectors.titleListItems).toArray();
            }
        }

        const articleList = [];
        for (const title of titleList) {
            try {
                let link = '';
                let titleText = '';

                if ($(title).is('a')) {
                    link = $(title).attr('href') || '';
                    // 获取真实的标题文本 - 使用 innerHTML 保留原始内容
                    titleText = $(title).html() || $(title).text().trim() || '';
                } else {
                    const linkElement = $(title).find('a[href]').first();
                    if (linkElement.length > 0) {
                        link = linkElement.attr('href') || '';
                        // 获取真实的标题文本 - 使用 innerHTML 保留原始内容
                        titleText = linkElement.html() || linkElement.text().trim() || '';
                    } else {
                        continue;
                    }
                }

                // 检查是否是有效的文章链接
                const urlKeywords = this.config.urlKeywords || '';
                if (link.includes(urlKeywords) || link.endsWith('.htm') || link.endsWith('.html')) {

                    // 跳过协议相对URL和外部链接
                    if (link.startsWith('//') || link.includes('www.gmw.cn/map') || link.includes('about.gmw.cn')) {
                        continue;
                    }

                    // 对于文摘报，跳过版面导航链接，只保留真正的文章链接
                    if (this.newspaperName === "文摘报") {
                        // 跳过版面导航链接（如 nbs.D110000wzb_02.htm）
                        if (link.includes('nbs.D110000wzb') && !link.includes('_' + year + month + day + '_')) {
                            continue;
                        }
                        // 只保留真正的文章链接（如 nw.D110000wzb_20250101_1-01.htm）
                        if (!link.includes('nw.D110000wzb_' + year + month + day + '_')) {
                            continue;
                        }
                    }

                    let fullUrl;
                    if (link.startsWith('http')) {
                        fullUrl = link;
                    } else {
                        // 特殊URL拼接处理
                        if (this.newspaperName === "中国消费者报") {
                            fullUrl = this.config.urlContent.replace('%s', link);
                        } else if (this.newspaperName === "工人日报") {
                            // 工人日报直接拼接相对路径
                            fullUrl = this.config.urlContent.replace('%s', link);
                        } else {
                            // 其他报纸使用标准逻辑
                            fullUrl = this.config.urlContent.replace(/%s/g, (match, offset, string) => {
                                const parts = [year, month, day, link];
                                const index = (string.substring(0, offset).match(/%s/g) || []).length;
                                return parts[index] || match;
                            });
                        }
                    }
                    
                    // 返回包含标题和URL的对象
                    articleList.push({
                        url: fullUrl,
                        title: titleText.trim()
                    });
                }
            } catch (error) {
                console.log(`解析文章链接失败: ${error.message}`);
                continue;
            }
        }

        return articleList;
    }

    /**
     * 根据URL获取文章内容
     */
    async getContentByUrl(articleUrl) {
        // 对于中国文化报，内容已经在API中获取，直接从缓存中返回
        if (this.newspaperName === "中国文化报" && this.articleCache) {
            const articleId = articleUrl.split('id=')[1];
            const cachedArticle = this.articleCache.find(article => article.id === articleId);
            if (cachedArticle) {
                // 保留原始 innerHTML
                return cachedArticle.title + '\n\n' + cachedArticle.content;
            }
        }

        // 对于经济观察报，内容已经在API中获取，直接从缓存中返回
        if (this.newspaperName === "经济观察报" && this.eeoArticleCache) {
            // 从虚拟URL中提取文章ID: eeo://article/142699 -> 142699
            const articleId = articleUrl.split('/').pop();
            const cachedArticle = this.eeoArticleCache.find(article => article.id === articleId);
            if (cachedArticle) {
                return cachedArticle.title + '\n\n' + cachedArticle.content;
            }
        }

        // 对于科技日报，内容已经在API中获取，直接从缓存中返回
        if (this.newspaperName === "科技日报" && this.kjrbArticleCache) {
            // 从虚拟URL中提取文章ID: kjrb://article/xxx -> xxx
            const articleId = articleUrl.split('/').pop();
            const cachedArticle = this.kjrbArticleCache.find(article => article.id === articleId);
            if (cachedArticle) {
                // 保留原始 innerHTML
                return cachedArticle.title + '\n\n' + cachedArticle.content;
            }
        }

        // 对于中国纪检监察报，内容已经在API中获取，直接从缓存中返回
        if (this.newspaperName === "中国纪检监察报" && this.jjjcbArticleCache) {
            // 从虚拟URL中提取文章ID: jjjcb://article/xxx -> xxx
            const articleId = articleUrl.split('/').pop();
            const cachedArticle = this.jjjcbArticleCache.find(article => article.id === articleId);
            if (cachedArticle) {
                // 确保包含docTitle，保留原始 innerHTML
                const title = cachedArticle.docTitle || cachedArticle.title || '';
                return title + '\n\n' + cachedArticle.content;
            }
        }

        // 对于解放军报，内容已经在API中获取，直接从缓存中返回
        if (this.newspaperName === "解放军报" && this.jfjbArticleCache) {
            // 从虚拟URL中提取文章ID: jfjb://article/xxx -> xxx
            const articleId = articleUrl.split('/').pop();
            // 使用宽松比较，因为API返回的ID是number，但URL中是string
            const cachedArticle = this.jfjbArticleCache.find(article => article.id == articleId);
            if (cachedArticle) {
                // 保留原始 innerHTML
                const title = cachedArticle.title || '';
                return title + '\n\n' + cachedArticle.content;
            }
        }

        // 对于中国组织人事报，内容已经在API中获取，直接从缓存中返回
        if (this.newspaperName === "中国组织人事报" && this.zzrsbArticleCache) {
            // 从虚拟URL中提取文章ID: zzrsb://article/xxx -> xxx
            const articleId = articleUrl.split('/').pop();
            const cachedArticle = this.zzrsbArticleCache.find(article => article.id === articleId);
            if (cachedArticle) {
                // 保留原始 innerHTML
                const title = cachedArticle.title || '';
                return title + '\n\n' + cachedArticle.content;
            }
        }

        // 对于解放日报，内容已经在API中获取，直接从缓存中返回
        if (this.newspaperName === "解放日报" && this.jfrbArticleCache) {
            // 从虚拟URL中提取文章ID: jfrb://article/xxx -> xxx
            const articleId = articleUrl.split('/').pop();
            const cachedArticle = this.jfrbArticleCache.find(article => article.id === articleId);
            if (cachedArticle) {
                // 保留原始 innerHTML
                const title = cachedArticle.title || '';
                return title + '\n\n' + cachedArticle.content;
            }
        }

        // 对于中国财经报，内容已经在API中获取，直接从缓存中返回
        if (this.newspaperName === "中国财经报" && this.cjrbArticleCache) {
            // 从虚拟URL中提取文章ID: cjrb://article/xxx -> xxx
            const articleId = articleUrl.split('/').pop();
            const cachedArticle = this.cjrbArticleCache.find(article => article.id === articleId);
            if (cachedArticle) {
                // 保留原始 innerHTML
                const title = cachedArticle.title || '';
                const subtitle = cachedArticle.subtitle ? `——${cachedArticle.subtitle}` : '';
                return title + subtitle + '\n\n' + cachedArticle.content;
            }
        }

        // 对于人民政协报，内容已经在API中获取，直接从缓存中返回
        if (this.newspaperName === "人民政协报" && this.rmzxbArticleCache) {
            // 从虚拟URL中提取文章ID: rmzxb://article/xxx -> xxx
            const articleId = articleUrl.split('/').pop();
            const cachedArticle = this.rmzxbArticleCache.find(article => article.id === articleId);
            if (cachedArticle) {
                // 保留原始 innerHTML
                const title = cachedArticle.title || '';
                return title + '\n\n' + cachedArticle.content;
            }
        }

        // 检查是否是虚拟URL，如果是但没有找到缓存，直接返回空
        if (articleUrl.includes('://') && !articleUrl.startsWith('http')) {
            console.log(`虚拟URL未找到对应缓存: ${articleUrl}`);
            return '';
        }

        // 对于中国消费者报，使用专门的SSL处理方法
        let html;
        if (this.newspaperName === "中国消费者报") {
            html = await this.fetchUrlWithCcnFallback(articleUrl);
        } else {
            html = await this.fetchUrl(articleUrl);
        }

        if (!html) {
            return '';
        }

        const $ = cheerio.load(html);
        const selectors = this.config.selectors;

        // 获取标题
        let title = '';
        const contentTitle = selectors.contentTitle;
        if (contentTitle) {
            if (Array.isArray(contentTitle)) {
                for (const selector of contentTitle) {
                    const titleElement = $(selector).first();
                    if (titleElement.length > 0) {
                        title = titleElement.text().trim();
                        break;
                    }
                }
            } else if (contentTitle.class) {
                const titleElement = $(`.${contentTitle.class}`).first();
                if (titleElement.length > 0) {
                    title = titleElement.text().trim();
                }
            }
        }

        // 获取正文
        let content = '';

        // 对于新华每日电讯，特殊处理使用 id="contenttext"
        if (this.newspaperName === "新华每日电讯") {
            const contentElement = $('#contenttext');
            if (contentElement.length > 0) {
                // contenttext 包含完整的HTML文档，需要进一步解析
                const contentHtml = contentElement.html();
                if (contentHtml) {
                    // 解析内部HTML
                    const innerDoc = cheerio.load(contentHtml);

                    // 查找包含正文的DIV标签（通常包含"新华社"开头的内容）
                    let innerContent = '';
                    innerDoc('div').each((i, el) => {
                        const text = innerDoc(el).text().trim();
                        if (text.includes('新华社') && text.length > 500) {
                            // 将<BR>标签转换为换行符
                            const htmlContent = innerDoc(el).html();
                            if (htmlContent) {
                                // 保留原始 innerHTML，只替换一些必要的空格实体
                                const preservedContent = htmlContent.replace(/&nbsp;/g, ' ');
                                if (preservedContent.length > innerContent.length) {
                                    innerContent = preservedContent;
                                }
                            }
                        }
                    });

                    content = innerContent || contentElement.html() || contentElement.text().trim();
                } else {
                    content = contentElement.html() || contentElement.text().trim();
                }
            }
        } else if (this.newspaperName === "中国社会报") {
            // 对于中国社会报，保留原始HTML结构
            const contentBody = selectors.contentBody;
            if (contentBody && contentBody.class) {
                const bodyElement = $(`.${contentBody.class}`);
                if (bodyElement.length > 0) {
                    // 保留原始innerHTML
                    content = bodyElement.html() || bodyElement.text().trim();
                }
            }
        } else if (this.newspaperName === "检察日报") {
            // 对于检察日报，保留原始HTML结构
            const contentBody = selectors.contentBody;
            if (contentBody) {
                const bodyElement = $(contentBody);
                if (bodyElement.length > 0) {
                    // 保留原始innerHTML
                    content = bodyElement.html() || bodyElement.text().trim();
                }
            }
        } else {
            const contentBody = selectors.contentBody;
            if (contentBody) {
                let bodyElement;
                if (contentBody.id) {
                    bodyElement = $(`#${contentBody.id}`);
                } else if (contentBody.class) {
                    bodyElement = $(`.${contentBody.class}`);
                } else if (typeof contentBody === 'string') {
                    bodyElement = $(contentBody);
                }

                if (bodyElement && bodyElement.length > 0) {
                    content = bodyElement.html() || bodyElement.text().trim();
                }
            }
        }

        return title + '\n\n' + content;
    }

    /**
     * 获取解放军报的版面列表（API模式）
     */
    async getJfjbPageList(year, month, day) {
        const timestamp = Date.now();
        const apiUrl = `http://www.81.cn/_szb/jfjb/${year}/${month}/${day}/index.json?t=${timestamp}`;

        try {
            const response = await this.axiosInstance.get(apiUrl);
            const data = response.data;

            const pageList = [];
            if (data.paperInfo && Array.isArray(data.paperInfo)) {
                for (const paper of data.paperInfo) {
                    if (paper.paperNumber && paper.webUrl) {
                        pageList.push(paper.webUrl);
                    }
                }
            }

            return pageList;
        } catch (error) {
            console.log(`获取解放军报API数据失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取工人日报的版面列表
     */
    async getGrrbPageList(year, month, day) {
        const url = `https://www.workercn.cn/papers/grrb/${year}/${month}/${day}/1/page.html`;

        try {
            const html = await this.fetchUrl(url);
            if (!html) return [];

            const $ = cheerio.load(html);
            const pageList = [];

            $('a[href*="/page.html"]').each((i, el) => {
                const href = $(el).attr('href');
                if (href && href.includes(`/${year}/${month}/${day}/`)) {
                    let fullUrl = href;
                    if (href.startsWith('/')) {
                        fullUrl = 'https://www.workercn.cn' + href;
                    }
                    pageList.push(fullUrl);
                }
            });

            // 去重并排序
            return [...new Set(pageList)].sort();
        } catch (error) {
            console.log(`获取工人日报版面列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取混合布局网站的版面和文章数据
     */
    async getMixedLayoutData(year, month, day) {
        // 构建首页URL
        let url;
        if (this.config.dateFormat === "YYYY-MM-DD") {
            url = this.config.urlTitle.replace(/%s/g, (match, offset, string) => {
                const parts = [year, month, day];
                const index = (string.substring(0, offset).match(/%s/g) || []).length;
                return parts[index] || match;
            });
        } else { // YYYYMMDD
            url = this.config.urlTitle.replace(/%s/g, (match, offset, string) => {
                const parts = [year, month, day];
                const index = (string.substring(0, offset).match(/%s/g) || []).length;
                return parts[index] || match;
            });
        }

        const html = await this.fetchUrl(url);
        if (!html) return [];

        try {
            const $ = cheerio.load(html);
            const selectors = this.config.selectors;

            // 查找版面标题
            const pageHeaders = $(selectors.pageListItems);
            const mixedData = [];

            pageHeaders.each((i, header) => {
                const pageTitle = $(header).text().trim();
                if (!pageTitle || !pageTitle.includes("版")) {
                    return;
                }

                // 查找该版面下的文章列表
                const nextElement = $(header).next();
                if (nextElement.is('ul')) {
                    nextElement.find('li a').each((j, link) => {
                        const href = $(link).attr('href');
                        if (href && href.includes(this.config.urlKeywords)) {
                            let fullUrl;
                            if (href.startsWith('http')) {
                                fullUrl = href;
                            } else {
                                fullUrl = this.config.urlContent.replace(/%s/g, (match, offset, string) => {
                                    const parts = [year, month, day, href];
                                    const index = (string.substring(0, offset).match(/%s/g) || []).length;
                                    return parts[index] || match;
                                });
                            }
                            mixedData.push(fullUrl);
                        }
                    });
                }
            });

            return mixedData;
        } catch (error) {
            console.log(`获取混合布局数据失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取解放军报的文章列表（API模式）
     */
    async getJfjbTitleList(year, month, day) {
        // 如果缓存已存在，直接返回所有文章（解放军报API返回所有版面的文章）
        if (this.jfjbArticleCache && this.jfjbArticleCache.length > 0) {
            return this.jfjbArticleCache.map(article => ({
                url: `jfjb://article/${article.id}`,
                title: article.title || '无标题'
            }));
        }

        const timestamp = Date.now();
        const apiUrl = `http://www.81.cn/_szb/jfjb/${year}/${month}/${day}/index.json?t=${timestamp}`;

        try {
            const response = await this.axiosInstance.get(apiUrl);
            const data = response.data;

            const articleList = [];
            // 缓存文章内容以供后续使用
            this.jfjbArticleCache = [];
            
            if (data.paperInfo && Array.isArray(data.paperInfo)) {
                for (const paper of data.paperInfo) {
                    if (paper.xyList && Array.isArray(paper.xyList)) {
                        for (const article of paper.xyList) {
                            if (article.id && article.content) {
                                // 缓存文章内容
                                this.jfjbArticleCache.push({
                                    id: article.id,
                                    content: article.content,
                                    title: article.title || '',
                                    paperNumber: paper.paperNumber || '01'
                                });
                                
                                // 返回包含标题和URL的对象
                                articleList.push({
                                    url: `jfjb://article/${article.id}`,
                                    title: article.title || '无标题'
                                });
                            }
                        }
                    }
                }
            }

            console.log(`解放军报缓存建立完成，共 ${this.jfjbArticleCache.length} 篇文章`);
            return articleList;
        } catch (error) {
            console.log(`获取解放军报文章列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取直接文章列表（新华每日电讯模式）
     */
    async getDirectArticleList(year, month, day) {
        // 构建首页URL
        let url;
        if (this.config.dateFormat === "YYYY-MM-DD") {
            url = this.config.urlTitle.replace(/%s/g, (match, offset, string) => {
                const parts = [year, month, day];
                const index = (string.substring(0, offset).match(/%s/g) || []).length;
                return parts[index] || match;
            });
        } else { // YYYYMMDD
            url = this.config.urlTitle.replace(/%s/g, (match, offset, string) => {
                const parts = [year, month, day];
                const index = (string.substring(0, offset).match(/%s/g) || []).length;
                return parts[index] || match;
            });
        }

        const html = await this.fetchUrl(url);
        if (!html) return [];

        try {
            const $ = cheerio.load(html);
            const selectors = this.config.selectors;
            const articleList = [];

            // 查找带有daoxiang属性的链接
            $(selectors.titleListItems).each((i, el) => {
                const daoxiang = $(el).attr('daoxiang');
                if (daoxiang) {
                    // 获取标题文本
                    const titleText = $(el).html() || $(el).text().trim() || '无标题';
                    
                    // 构建完整的文章URL
                    const fullUrl = this.config.urlContent.replace(/%s/g, (match, offset, string) => {
                        const parts = [year, month, day, daoxiang];
                        const index = (string.substring(0, offset).match(/%s/g) || []).length;
                        return parts[index] || match;
                    });
                    
                    articleList.push({
                        url: fullUrl,
                        title: titleText.trim()
                    });
                }
            });

            console.log(`新华每日电讯找到 ${articleList.length} 篇文章`);
            return articleList;
        } catch (error) {
            console.log(`获取新华每日电讯文章列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 检查报纸当天是否可用
     */
    async checkNewspaperAvailability(year, month, day) {
        // 如果没有urlTitle，跳过检查
        if (!this.config.urlTitle) {
            return true;
        }

        // 构建检查URL
        let url;
        if (this.config.dateFormat === "YYYY-MM-DD") {
            url = this.config.urlTitle.replace(/%s/g, (match, offset, string) => {
                const parts = [year, month, day];
                const index = (string.substring(0, offset).match(/%s/g) || []).length;
                return parts[index] || match;
            });
        } else { // YYYYMMDD
            url = this.config.urlTitle.replace(/%s/g, (match, offset, string) => {
                const parts = [year, month, day];
                const index = (string.substring(0, offset).match(/%s/g) || []).length;
                return parts[index] || match;
            });
        }

        try {
            const html = await this.fetchUrl(url);
            if (!html) {
                console.log(`无法访问 ${this.newspaperName} 检查页面: ${url}`);
                return false;
            }

            const $ = cheerio.load(html);
            const title = $('head title').text().trim();

            // 检查标题是否包含"页面不存在"
            if (title.includes('页面不存在')) {
                console.log(`${this.newspaperName} ${year}-${month}-${day} 页面不存在`);
                return false;
            }

            console.log(`${this.newspaperName} ${year}-${month}-${day} 报纸可用`);
            return true;

        } catch (error) {
            console.log(`检查 ${this.newspaperName} 可用性失败: ${error.message}`);
            return false;
        }
    }

    /**
     * 获取中国社会报的版面列表（解析重定向）
     */
    async getZgshbPageList(year, month, day) {
        // 构建pub_index.html URL
        const pubIndexUrl = this.config.urlTitle.replace(/%s/g, (match, offset, string) => {
            const parts = [year, month, day];
            const index = (string.substring(0, offset).match(/%s/g) || []).length;
            return parts[index] || match;
        });

        try {
            const html = await this.fetchUrl(pubIndexUrl);
            if (!html) return [];

            // 解析META REFRESH重定向
            const refreshMatch = html.match(/CONTENT="0;\s*URL=([^"]+)"/i);
            if (!refreshMatch) {
                console.log("中国社会报：未找到重定向URL");
                return [];
            }

            const redirectPath = refreshMatch[1];
            console.log(`中国社会报重定向到: ${redirectPath}`);

            // 构建完整的重定向URL
            const baseUrl = 'https://epaper.shehuiwang.cn';
            const fullRedirectUrl = baseUrl + redirectPath;

            // 访问重定向页面获取版面列表
            const redirectHtml = await this.fetchUrl(fullRedirectUrl);
            if (!redirectHtml) {
                console.log("中国社会报：无法访问重定向页面");
                return [];
            }

            const $ = cheerio.load(redirectHtml);
            const pageList = [];

            // 从 .listTitle 中的 a 标签获取版面链接
            $('.listTitle a').each((i, el) => {
                const href = $(el).attr('href');
                if (href && href.includes('/A')) {
                    let fullUrl;
                    if (href.startsWith('http')) {
                        fullUrl = href;
                    } else {
                        fullUrl = baseUrl + href;
                    }
                    pageList.push(fullUrl);
                }
            });

            console.log(`中国社会报找到 ${pageList.length} 个版面`);
            return pageList;

        } catch (error) {
            console.log(`获取中国社会报版面列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取中国社会报的文章列表
     */
    async getZgshbTitleList(year, month, day, pageUrl) {
        try {
            const html = await this.fetchUrl(pageUrl);
            if (!html) return [];

            const $ = cheerio.load(html);
            const articleList = [];

            // 查找 href="story/xxx.shtml" 格式的文章链接
            $('a[href^="story/"]').each((i, el) => {
                const href = $(el).attr('href');
                if (href && href.endsWith('.shtml')) {
                    // 获取标题文本
                    const titleText = $(el).html() || $(el).text().trim() || '无标题';
                    
                    // 构建完整的文章URL
                    const baseUrl = pageUrl.substring(0, pageUrl.lastIndexOf('/') + 1);
                    const fullUrl = baseUrl + href;
                    
                    articleList.push({
                        url: fullUrl,
                        title: titleText.trim()
                    });
                }
            });

            console.log(`中国社会报版面找到 ${articleList.length} 篇文章`);
            return articleList;

        } catch (error) {
            console.log(`获取中国社会报文章列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取检察日报的版面列表
     */
    async getJcrbPageList(year, month, day) {
        // 构建版面列表URL
        const plistUrl = `https://r.jina.ai/https://newspaper.jcrb.com/${year}/${year}${month}${day}/${year}${month}${day}_001/${year}${month}${day}_001.html`;
        console.log(plistUrl)

        try {
            const html = await this.fetchUrl(plistUrl);
            if (!html) return [];

            const $ = cheerio.load(html);
            const pageList = [];

            // 查找以.html结尾的链接
            $('#listpage > div > table a[href$=".html"]').each((i, el) => {
                const href = $(el).attr('href');
                if (href && href.endsWith('.html')) {
                    let fullUrl;
                    if (href.startsWith('http')) {
                        fullUrl = href;
                    } else {
                        // 构建完整URL
                        const baseUrl = `https://newspaper.jcrb.com/${year}/${year}${month}${day}/`;
                        fullUrl = baseUrl + href;
                        console.log(fullUrl)
                    }
                    pageList.push(fullUrl);
                }
            });

            console.log(`检察日报找到 ${pageList} 个版面`);
            return pageList;

        } catch (error) {
            console.log(`获取检察日报版面列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取检察日报的文章列表
     */
    async getJcrbTitleList(year, month, day, pageUrl) {
        try {
            const html = await this.fetchUrl(pageUrl);
            if (!html) return [];

            const $ = cheerio.load(html);
            const articleList = [];

            // 查找.STYLE9.STYLE9元素的最近tr父元素
            $('.STYLE9.STYLE9').each((i, el) => {
                const trParent = $(el).closest('tr');
                if (trParent.length > 0) {
                    const onclick = trParent.attr('onclick');
                    if (onclick && onclick.includes('window.location.href=')) {
                        // 提取onclick中的链接
                        const match = onclick.match(/window\.location\.href='([^']+)'/);
                        if (match && match[1]) {
                            let articlePath = match[1];
                            // 处理相对路径
                            if (articlePath.startsWith('../')) {
                                articlePath = articlePath.substring(3);
                            }
                            
                            // 获取标题文本
                            const titleText = $(el).html() || $(el).text().trim() || '无标题';
                            
                            // 构建完整的文章URL
                            const baseUrl = `https://newspaper.jcrb.com/${year}/${year}${month}${day}/`;
                            const fullUrl = baseUrl + articlePath;
                            
                            articleList.push({
                                url: fullUrl,
                                title: titleText.trim()
                            });
                        }
                    }
                }
            });

            console.log(`检察日报版面找到 ${articleList.length} 篇文章`);
            return articleList;

        } catch (error) {
            console.log(`获取检察日报文章列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 安全Base64编码（中国文化报API专用）
     */
    safeEncodeBase64(obj) {
        try {
            const jsonStr = JSON.stringify(obj);
            return Buffer.from(jsonStr, 'utf8').toString('base64');
        } catch (error) {
            console.log(`Base64编码失败: ${error.message}`);
            return '';
        }
    }

    /**
     * 获取中国文化报的版面列表（自定义API模式）
     */
    async getZgwhbPageList(year, month, day) {
        try {
            const apiConfig = this.config.apiConfig;

            // 构建查询条件
            const condition = {
                date: { $lte: `${year}-${month}-${day}` }
            };

            // 构建API请求参数
            const requestData = {
                condition: condition,
                range: {
                    structure: 0,
                    data: 1,
                    total: 0
                },
                content: "",
                sort: {
                    date: "-1"
                },
                pagination: {
                    currentPage: 1,
                    pageSize: 10 // 增加页面大小以获取更多数据
                }
            };

            // Base64编码请求数据
            const encodedData = this.safeEncodeBase64(requestData);

            // 构建API URL
            const apiUrl = `${apiConfig.url}?token=${apiConfig.token}&data=${encodedData}`;

            console.log(`中国文化报API请求: ${apiUrl.substring(0, 100)}...`);

            // 发送API请求
            const response = await this.axiosInstance.get(apiUrl, {
                headers: {
                    'Accept': 'application/json, text/plain, */*',
                    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
                    'Referer': 'https://npaper.ccmapp.cn/',
                    'User-Agent': this.headers['User-Agent']
                }
            });

            if (response.status !== 200 || !response.data) {
                console.log(`中国文化报API请求失败: ${response.status}`);
                return [];
            }

            const apiData = response.data;
            console.log(`中国文化报API响应状态: ${apiData.status || 'unknown'}`);

            // 解析API响应
            if (apiData.state === 200 && apiData.data && apiData.data.list && Array.isArray(apiData.data.list)) {
                const articles = [];
                const targetDate = `${year}-${month}-${day}`;

                for (const item of apiData.data.list) {
                    // 检查日期匹配
                    if (item.date === targetDate) {
                        // 解析digitaldata JSON字符串
                        if (item.digitaldata) {
                            try {
                                const digitalData = JSON.parse(item.digitaldata);

                                // 遍历每个版面
                                if (digitalData.data && Array.isArray(digitalData.data)) {
                                    for (const page of digitalData.data) {
                                        // 遍历每个版面的文章
                                        if (page.polygons && Array.isArray(page.polygons)) {
                                            for (const polygon of page.polygons) {
                                                if (polygon.id && polygon.title && polygon.content) {
                                                    // 构建文章URL，使用polygon的id
                                                    const articleUrl = `https://npaper.ccmapp.cn/zh-CN/detail?id=${polygon.id}`;
                                                    articles.push({
                                                        url: articleUrl,
                                                        title: polygon.title,
                                                        content: polygon.content,
                                                        id: polygon.id,
                                                        pageTitle: page.pageTitle || page.title || '未知版面'
                                                    });
                                                }
                                            }
                                        }
                                    }
                                }
                            } catch (parseError) {
                                console.log(`解析digitaldata失败: ${parseError.message}`);
                                continue;
                            }
                        }
                    }
                }

                // 缓存文章数据以供后续使用
                this.articleCache = articles;

                console.log(`中国文化报找到 ${articles.length} 篇文章`);
                // 返回包含标题和URL的对象数组
                return articles.map(article => ({
                    url: article.url,
                    title: article.title || '无标题'
                }));
            } else {
                console.log(`中国文化报API响应格式异常`);
                return [];
            }

        } catch (error) {
            console.log(`获取中国文化报API数据失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取中国经济导报的文章列表
     */
    async getCehTitleList(year, month, day, pageUrl) {
        try {
            const html = await this.fetchUrl(pageUrl);
            if (!html) return [];

            const $ = cheerio.load(html);
            const articleList = [];

            // 查找.title_in元素的父元素a标签
            $('.title_in').each((i, el) => {
                const parentA = $(el).parent('a');
                if (parentA.length > 0) {
                    const href = parentA.attr('href');
                    if (href && href.endsWith('.htm')) {
                        // 获取标题文本
                        const titleText = $(el).html() || $(el).text().trim() || '无标题';
                        
                        // 构建完整的文章URL
                        // 从版面URL中提取基础路径
                        const baseUrl = pageUrl.substring(0, pageUrl.lastIndexOf('/') + 1);
                        const fullUrl = baseUrl + href;
                        
                        articleList.push({
                            url: fullUrl,
                            title: titleText.trim()
                        });
                    }
                }
            });

            console.log(`中国经济导报版面找到 ${articleList.length} 篇文章`);
            return articleList;

        } catch (error) {
            console.log(`获取中国经济导报文章列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取经济观察报的起始qid（固定从1204开始）
     */
    getEeoStartQid() {
        // 经济观察报的qid不是根据时间算的，直接从1204开始
        return this.config.apiConfig.startQid;
    }

    /**
     * 获取经济观察报的版面列表（API模式）
     */
    async getEeoPageList(year, month, day) {
        try {
            const apiConfig = this.config.apiConfig;
            const targetDate = `${year}-${month}-${day}`;

            console.log(`经济观察报：搜索 ${targetDate} 的期刊，从qid=${apiConfig.startQid}开始`);

            // 先检查第一期的日期，如果目标日期早于第一期，直接返回空
            try {
                const firstParams = {
                    ...apiConfig.params,
                    qid: apiConfig.startQid
                };

                const firstResponse = await this.axiosInstance.get(apiConfig.baseUrl, { params: firstParams });

                if (firstResponse.data.state !== false) {
                    const firstIssueDate = firstResponse.data.data.date;
                    console.log(`经济观察报：第一期日期=${firstIssueDate}`);

                    if (new Date(targetDate) < new Date(firstIssueDate)) {
                        console.log(`经济观察报：目标日期${targetDate}早于第一期${firstIssueDate}，无数据`);
                        return [];
                    }

                    // 如果第一期就是目标日期，直接返回
                    if (firstIssueDate === targetDate) {
                        console.log(`经济观察报：找到匹配期刊 qid=${apiConfig.startQid}, 日期=${firstIssueDate}`);

                        // 缓存文章数据
                        this.eeoArticleCache = [];
                        firstResponse.data.data.list.forEach(section => {
                            if (section.article_list && Array.isArray(section.article_list)) {
                                section.article_list.forEach(article => {
                                    this.eeoArticleCache.push({
                                        id: article.id,
                                        title: article.title,
                                        content: article.content,
                                        author: article.authorName,
                                        type: article.article_type,
                                        number: article.number,
                                        publishTime: article.publishTime,
                                        url: `eeo://article/${article.id}`
                                    });
                                });
                            }
                        });

                        return [`eeo://edition/${firstResponse.data.data.edition_number}`];
                    }
                }
            } catch (error) {
                console.log(`经济观察报：检查第一期失败: ${error.message}`);
            }

            // 从第二期开始向后搜索，直到找到目标日期或没有更多数据
            for (let qid = apiConfig.startQid + 1; qid <= apiConfig.startQid + 1000; qid++) {
                const params = {
                    ...apiConfig.params,
                    qid: qid
                };

                try {
                    const response = await this.axiosInstance.get(apiConfig.baseUrl, { params });

                    if (response.data.state === false) {
                        console.log(`经济观察报：qid=${qid} 无数据，搜索结束`);
                        break;
                    }

                    const data = response.data.data;
                    const issueDate = data.date;

                    console.log(`经济观察报：qid=${qid} 对应日期=${issueDate}`);

                    // 检查日期是否匹配
                    if (issueDate === targetDate) {
                        console.log(`经济观察报：找到匹配期刊 qid=${qid}, 日期=${issueDate}`);

                        // 缓存文章数据 - 处理嵌套的article_list结构
                        this.eeoArticleCache = [];
                        data.list.forEach(section => {
                            if (section.article_list && Array.isArray(section.article_list)) {
                                section.article_list.forEach(article => {
                                    this.eeoArticleCache.push({
                                        id: article.id,
                                        title: article.title,
                                        content: article.content,
                                        author: article.authorName,
                                        type: article.article_type,
                                        number: article.number,
                                        publishTime: article.publishTime,
                                        url: `eeo://article/${article.id}` // 虚拟URL
                                    });
                                });
                            }
                        });

                        // 返回虚拟的版面URL列表
                        return [`eeo://edition/${data.edition_number}`];
                    }

                    // 如果当前期刊的日期已经超过目标日期，停止搜索
                    if (new Date(issueDate) > new Date(targetDate)) {
                        console.log(`经济观察报：期刊日期${issueDate}已超过目标日期${targetDate}，停止搜索`);
                        break;
                    }

                } catch (error) {
                    console.log(`经济观察报：qid=${qid} 请求失败: ${error.message}`);
                    continue;
                }
            }

            console.log(`经济观察报：未找到 ${targetDate} 的期刊`);
            return [];

        } catch (error) {
            console.log(`获取经济观察报版面列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取经济观察报的文章列表（API模式）
     */
    async getEeoTitleList(year, month, day) {
        try {
            if (!this.eeoArticleCache || this.eeoArticleCache.length === 0) {
                console.log('经济观察报：没有缓存的文章数据');
                return [];
            }

            console.log(`经济观察报：从缓存中找到 ${this.eeoArticleCache.length} 篇文章`);

            // 返回包含标题和URL的对象数组
            return this.eeoArticleCache.map(article => ({
                url: article.url,
                title: article.title || '无标题'
            }));

        } catch (error) {
            console.log(`获取经济观察报文章列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取深圳特区数字报的版面列表（生成常见版面）
     */
    async getSztqbPageList(year, month, day) {
        try {
            // 深圳特区数字报没有版面列表页，直接生成常见版面URL
            const commonPages = ['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07', 'A08'];
            const pageList = [];

            for (const pageId of commonPages) {
                const pageUrl = this.config.urlLink.replace(/%s/g, (match, offset, string) => {
                    const parts = [year, month, day, pageId];
                    const index = (string.substring(0, offset).match(/%s/g) || []).length;
                    return parts[index] || match;
                });

                // 检查版面是否存在
                try {
                    const html = await this.fetchUrl(pageUrl);
                    if (html && html.includes('newslist')) {
                        pageList.push(pageUrl);
                        console.log(`深圳特区数字报：找到版面 ${pageId}`);
                    }
                } catch (error) {
                    console.log(`深圳特区数字报：版面 ${pageId} 不存在`);
                }
            }

            console.log(`深圳特区数字报：共找到 ${pageList.length} 个版面`);
            return pageList;

        } catch (error) {
            console.log(`获取深圳特区数字报版面列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取深圳特区数字报的文章列表
     */
    async getSztqbTitleList(year, month, day, pageUrl) {
        try {
            const html = await this.fetchUrl(pageUrl);
            if (!html) return [];

            const $ = cheerio.load(html);
            const articleList = [];

            // 查找newslist中的a标签
            $('.newslist a').each((i, el) => {
                const href = $(el).attr('href');
                const title = $(el).text().trim();

                if (href && title) {
                    // href格式：../../../content/202508/14/content_3371678.html
                    // 需要提取content文件名
                    const contentMatch = href.match(/content_(\d+)\.html$/);
                    if (contentMatch) {
                        const contentFile = `content_${contentMatch[1]}.html`;

                        // 从pageUrl中提取版面ID
                        const pageMatch = pageUrl.match(/node_([A-Z]\d+)\.html$/);
                        if (pageMatch) {
                            const pageId = pageMatch[1];

                            // 构建文章URL：版面URL + ?link=content文件名
                            const articleUrl = this.config.urlContent.replace(/%s/g, (match, offset, string) => {
                                const parts = [year, month, day, pageId, contentFile];
                                const index = (string.substring(0, offset).match(/%s/g) || []).length;
                                return parts[index] || match;
                            });

                            articleList.push({
                                url: articleUrl,
                                title: title
                            });
                        }
                    }
                }
            });

            console.log(`深圳特区数字报版面找到 ${articleList.length} 篇文章`);
            return articleList;

        } catch (error) {
            console.log(`获取深圳特区数字报文章列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取中国改革报的文章列表
     */
    async getCfgwTitleList(year, month, day, pageUrl) {
        try {
            const html = await this.fetchUrl(pageUrl);
            if (!html) return [];

            const $ = cheerio.load(html);
            const articleList = [];

            // 查找articlelist中的a标签
            $('#articlelist a').each((i, el) => {
                const href = $(el).attr('href');
                const title = $(el).text().trim();

                if (href && title) {
                    // href格式：../../content/202508/13/content_72568.htm
                    // 需要转换为绝对路径
                    if (href.startsWith('../../content/')) {
                        // 提取content部分：content/202508/13/content_72568.htm
                        const contentPath = href.substring(6); // 去掉 ../../

                        // 构建完整的文章URL
                        const articleUrl = this.config.urlContent.replace(/%s/g, (match, offset, string) => {
                            // 从contentPath中提取日期和文件名：content/202508/13/content_72568.htm
                            const pathParts = contentPath.split('/');
                            if (pathParts.length >= 4) {
                                const dateStr = pathParts[1]; // 202508
                                const dayStr = pathParts[2];  // 13
                                const fileName = pathParts[3]; // content_72568.htm

                                const parts = [year, month, day, fileName];
                                const index = (string.substring(0, offset).match(/%s/g) || []).length;
                                return parts[index] || match;
                            }
                            return match;
                        });

                        articleList.push({
                            url: articleUrl,
                            title: title
                        });
                    }
                }
            });

            console.log(`中国改革报版面找到 ${articleList.length} 篇文章`);
            return articleList;

        } catch (error) {
            console.log(`获取中国改革报文章列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取科技日报的版面列表（API模式）
     */
    async getKjrbPageList(year, month, day) {
        try {
            const apiConfig = this.config.apiConfig;
            const periodTime = `${year}-${month}-${day}`;

            console.log(`科技日报：获取 ${periodTime} 的版面列表`);

            // 构建版面API请求数据
            const requestData = {
                code: apiConfig.code,
                siteId: apiConfig.siteId,
                periodTime: periodTime
            };

            // 发送版面API请求
            const response = await this.axiosInstance.post(apiConfig.editionsUrl, requestData, {
                headers: apiConfig.headers
            });

            if (response.status !== 200 || !response.data) {
                console.log(`科技日报版面API请求失败: ${response.status}`);
                return [];
            }

            const apiData = response.data;
            console.log(`科技日报版面API响应:`, JSON.stringify(apiData, null, 2));

            // 解析版面数据
            const editions = [];
            if (apiData.obj && apiData.obj.editionList && Array.isArray(apiData.obj.editionList)) {
                for (const edition of apiData.obj.editionList) {
                    if (edition.id && edition.editionName) {
                        editions.push({
                            id: edition.id,
                            name: edition.editionName,
                            url: `kjrb://edition/${edition.id}` // 虚拟URL，包含版面ID
                        });
                        console.log(`科技日报：找到版面 ${edition.editionName} (ID: ${edition.id})`);
                    }
                }
            }

            // 缓存版面数据以供后续使用
            this.kjrbEditionCache = editions;

            console.log(`科技日报：共找到 ${editions.length} 个版面`);
            return editions.map(edition => edition.url);

        } catch (error) {
            console.log(`获取科技日报版面列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取科技日报的文章列表（API模式）
     */
    async getKjrbTitleList(year, month, day, pageUrl) {
        try {
            // 从虚拟URL中提取版面ID: kjrb://edition/1603debbcb99426abd11d099fad9ff58
            const editionId = pageUrl.split('/').pop();
            
            const apiConfig = this.config.apiConfig;

            console.log(`科技日报：获取版面 ${editionId} 的文章列表`);

            // 构建文章API请求数据
            const requestData = {
                siteId: apiConfig.siteId,
                id: editionId
            };

            // 发送文章API请求
            const response = await this.axiosInstance.post(apiConfig.articlesUrl, requestData, {
                headers: apiConfig.headers
            });

            if (response.status !== 200 || !response.data) {
                console.log(`科技日报文章API请求失败: ${response.status}`);
                return [];
            }

            const apiData = response.data;
            console.log(`科技日报文章API响应:`, JSON.stringify(apiData, null, 2));

            // 解析文章数据
            const articles = [];
            if (apiData.list && Array.isArray(apiData.list)) {
                for (const article of apiData.list) {
                    if (article.id && article.title) {
                        articles.push({
                            id: article.id,
                            title: article.title,
                            content: article.content || '',
                            author: article.author || '',
                            publishTime: article.publishTime || '',
                            url: `kjrb://article/${article.id}` // 虚拟URL，包含文章ID
                        });
                        console.log(`科技日报：找到文章 ${article.title} (ID: ${article.id})`);
                    }
                }
            }

            // 缓存文章数据以供后续使用
            if (!this.kjrbArticleCache) {
                this.kjrbArticleCache = [];
            }
            this.kjrbArticleCache = this.kjrbArticleCache.concat(articles);

            console.log(`科技日报版面：共找到 ${articles.length} 篇文章`);
            return articles.map(article => ({
                url: article.url,
                title: article.title || '无标题'
            }));

        } catch (error) {
            console.log(`获取科技日报文章列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取中国纪检监察报的版面列表（API模式）
     */
    async getJjjcbPageList(year, month, day) {
        try {
            const apiConfig = this.config.apiConfig;
            const menuUrl = apiConfig.baseUrl + apiConfig.menuApi;
            
            // 格式化日期为YYYYMMDD
            const docPubTime = `${year}${month.padStart(2, '0')}${day.padStart(2, '0')}`;
            
            console.log(`正在请求API: ${menuUrl}`);
            console.log(`请求参数: docPubTime=${docPubTime}`);
            
            // 检查Cookie是否有效
            if (apiConfig.headers['Cookie'] === 'PLEASE_UPDATE_WITH_VALID_COOKIE_FROM_BROWSER') {
                console.log('❌ 请先更新配置文件中的Cookie');
                console.log('运行 "node jjjcb_cookie_helper.js" 查看获取Cookie的详细步骤');
                return [];
            }
            
            console.log('🔄 尝试访问中国纪检监察报API...');
            console.log('⚠️  该网站有强反爬虫机制，可能需要验证码验证');
            
            try {
                // 直接尝试API请求
                const response = await this.axiosInstance.post(menuUrl, 
                    `docPubTime=${docPubTime}`,
                    {
                        headers: apiConfig.headers,
                        timeout: 15000,
                        maxRedirects: 0,
                        validateStatus: (status) => status < 500
                    }
                );

                console.log(`API响应状态: ${response.status}`);
                
                if (response.status === 200) {
                    if (typeof response.data === 'object' && response.data.success) {
                        console.log('✅ API响应成功，解析数据...');
                        const data = response.data;
                        const pageList = [];

                        if (data.data && Array.isArray(data.data)) {
                            for (const page of data.data) {
                                if (page.guid) {
                                    pageList.push(`jjjcb://page/${page.guid}`);
                                }
                            }
                        }

                        console.log(`中国纪检监察报 ${year}-${month}-${day} 获取到 ${pageList.length} 个版面`);
                        return pageList;
                    } else if (typeof response.data === 'string' && response.data.includes('<html>')) {
                        console.log('⚠️  API返回HTML页面，触发了验证码验证');
                        console.log('请在浏览器中重新访问网站完成验证码验证，然后更新Cookie');
                    } else {
                        console.log('⚠️  API返回了意外的数据格式');
                        console.log('数据预览:', JSON.stringify(response.data).substring(0, 200));
                    }
                } else if (response.status === 307) {
                    console.log('⚠️  API返回307重定向，可能Cookie已过期');
                    console.log('请重新获取Cookie并更新配置文件');
                } else {
                    console.log(`⚠️  API返回状态码: ${response.status}`);
                }
                
            } catch (axiosError) {
                console.log(`❌ API请求失败: ${axiosError.message}`);
                if (axiosError.response) {
                    console.log(`响应状态: ${axiosError.response.status}`);
                    if (axiosError.response.status === 307) {
                        console.log('这是重定向错误，通常表示Cookie已过期');
                    }
                }
            }
            
            // 如果axios失败，尝试curl命令
            console.log('尝试使用curl命令访问API...');

            const curlResult = await this.tryJjjcbWithCurl(menuUrl, docPubTime, apiConfig.headers);
            if (curlResult && !curlResult.includes('<html>')) {
                try {
                    const data = JSON.parse(curlResult);
                    const pageList = [];

                    if (data && data.success && data.data && Array.isArray(data.data)) {
                        for (const page of data.data) {
                            if (page.guid) {
                                pageList.push(`jjjcb://page/${page.guid}`);
                            }
                        }
                    } else if (data && Array.isArray(data)) {
                        for (const page of data) {
                            if (page.guid) {
                                pageList.push(`jjjcb://page/${page.guid}`);
                            }
                        }
                    }

                    console.log(`中国纪检监察报 ${year}-${month}-${day} 获取到 ${pageList.length} 个版面`);
                    return pageList;
                } catch (parseError) {
                    console.log('curl返回的不是有效的JSON数据');
                }
            }

            // 如果curl失败，尝试axios
            const response = await this.axiosInstance.post(menuUrl, 
                `docPubTime=${docPubTime}`,
                {
                    headers: {
                        ...apiConfig.headers
                    },
                    maxRedirects: 5,
                    validateStatus: (status) => status < 500
                }
            );

            console.log(`API响应状态: ${response.status}`);
            
            if (response.status === 307 || response.status === 302) {
                console.log('API返回重定向，网站可能有反爬虫机制');
                console.log('请确保Cookie是有效的，或者在浏览器中重新获取Cookie');
                return [];
            }
            
            if (typeof response.data === 'string' && response.data.includes('<html>')) {
                console.log('API返回HTML页面，可能需要验证码验证');
                return [];
            }
            
            console.log(`API响应数据:`, JSON.stringify(response.data, null, 2));

            const data = response.data;
            const pageList = [];

            if (data && data.success && data.data && Array.isArray(data.data)) {
                for (const page of data.data) {
                    if (page.guid) {
                        // 使用虚拟URL格式存储版面信息
                        pageList.push(`jjjcb://page/${page.guid}`);
                    }
                }
            } else if (data && Array.isArray(data)) {
                // 如果直接返回数组
                for (const page of data) {
                    if (page.guid) {
                        pageList.push(`jjjcb://page/${page.guid}`);
                    }
                }
            }

            console.log(`中国纪检监察报 ${year}-${month}-${day} 获取到 ${pageList.length} 个版面`);
            return pageList;
        } catch (error) {
            console.log(`获取中国纪检监察报版面列表失败: ${error.message}`);
            if (error.response) {
                console.log(`响应状态: ${error.response.status}`);
                console.log(`响应数据:`, typeof error.response.data === 'string' ? 
                    error.response.data.substring(0, 500) + '...' : 
                    JSON.stringify(error.response.data, null, 2));
            }
            return [];
        }
    }

    /**
     * 获取中国纪检监察报的文章列表（API模式）
     */
    async getJjjcbTitleList(year, month, day, pageUrl) {
        try {
            // 从虚拟URL中提取版面guid: jjjcb://page/xxx -> xxx
            const pageGuid = pageUrl.split('/').pop();
            
            const apiConfig = this.config.apiConfig;
            const detailUrl = apiConfig.baseUrl + apiConfig.detailApi;
            
            const response = await this.axiosInstance.post(detailUrl,
                `guid=${pageGuid}`,
                {
                    headers: apiConfig.headers
                }
            );

            const data = response.data;
            const articleList = [];
            
            // 初始化文章缓存
            if (!this.jjjcbArticleCache) {
                this.jjjcbArticleCache = [];
            }

            if (data && data.success && data.data && Array.isArray(data.data)) {
                for (const article of data.data) {
                    if (article.guid && article.docTitle) {
                        // 缓存文章内容
                        this.jjjcbArticleCache.push({
                            id: article.guid,
                            title: article.title || '',
                            docTitle: article.docTitle || '', // 保存docTitle
                            content: article.docContent || article.content || '',
                            author: article.author || '',
                            publishTime: article.publishTime || ''
                        });
                        
                        // 返回包含标题和URL的对象
                        articleList.push({
                            url: `jjjcb://article/${article.guid}`,
                            title: article.docTitle || article.title || '无标题'
                        });
                    }
                }
            }

            console.log(`中国纪检监察报版面 ${pageGuid} 获取到 ${articleList.length} 篇文章`);
            return articleList;
        } catch (error) {
            console.log(`获取中国纪检监察报文章列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 使用curl命令访问中国纪检监察报API
     */
    async tryJjjcbWithCurl(url, docPubTime, headers) {
        return new Promise((resolve) => {
            try {
                const curlArgs = [
                    '-s', '-X', 'POST',
                    '--connect-timeout', '15',
                    '--max-time', '30',
                    '--compressed', // 支持gzip压缩
                    '--data-raw', `docPubTime=${docPubTime}`
                ];

                // 添加所有headers，包括Cookie
                for (const [key, value] of Object.entries(headers)) {
                    if (value && value !== 'PLEASE_UPDATE_WITH_VALID_COOKIE_FROM_BROWSER') {
                        curlArgs.push('-H', `${key}: ${value}`);
                    }
                }

                curlArgs.push(url);

                console.log('curl命令:', 'curl', curlArgs.join(' '));

                const curl = spawn('curl', curlArgs);

                let data = '';
                let errorData = '';
                
                curl.stdout.on('data', (chunk) => {
                    data += chunk;
                });
                
                curl.stderr.on('data', (chunk) => {
                    errorData += chunk;
                });

                curl.on('close', (code) => {
                    if (code === 0 && data && !data.includes('<html>')) {
                        console.log('curl请求成功，返回数据长度:', data.length);
                        resolve(data);
                    } else {
                        if (errorData) {
                            console.log('curl错误:', errorData);
                        }
                        if (data && data.includes('<html>')) {
                            console.log('curl返回HTML页面，可能是重定向或验证码');
                        }
                        resolve(null);
                    }
                });

                curl.on('error', (error) => {
                    console.log('curl执行错误:', error.message);
                    resolve(null);
                });

                // 30秒超时
                setTimeout(() => {
                    curl.kill();
                    resolve(null);
                }, 30000);

            } catch (error) {
                console.log('curl方法异常:', error.message);
                resolve(null);
            }
        });
    }

    /**
     * 获取中国组织人事报的版面列表（自定义API模式）
     */
    async getZzrsbPageList(year, month, day) {
        try {
            const apiConfig = this.config.apiConfig;
            
            // 第一步：获取日期ID列表
            const dateListResponse = await this.axiosInstance.post(
                apiConfig.dateListUrl,
                JSON.stringify({
                    years: year,
                    months: month.padStart(2, '0')
                }),
                {
                    headers: apiConfig.headers
                }
            );

            if (!dateListResponse.data || dateListResponse.data.code !== 200) {
                console.log('获取日期列表失败:', dateListResponse.data);
                return [];
            }

            // 查找指定日期的ID
            const targetDate = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
            const dateItem = dateListResponse.data.data.find(item => 
                item.releaseDate === targetDate
            );

            if (!dateItem) {
                console.log(`未找到 ${targetDate} 的报纸数据`);
                return [];
            }

            console.log(`找到 ${targetDate} 的报纸，ID: ${dateItem.id}, 期号: ${dateItem.columnName}`);

            // 第二步：获取版面和文章信息
            const pageListResponse = await this.axiosInstance.post(
                apiConfig.pageListUrl,
                JSON.stringify({
                    id: dateItem.id
                }),
                {
                    headers: apiConfig.headers
                }
            );

            if (!pageListResponse.data || pageListResponse.data.code !== 200) {
                console.log('获取版面列表失败:', pageListResponse.data);
                return [];
            }

            const pageData = pageListResponse.data.data;
            if (!pageData || !pageData.dianzibaoShowList) {
                console.log('版面数据为空');
                return [];
            }

            // 初始化文章缓存
            if (!this.zzrsbArticleCache) {
                this.zzrsbArticleCache = [];
            }

            const pageList = [];
            
            // 处理每个版面
            for (const page of pageData.dianzibaoShowList) {
                if (page.areaCoordinateList && page.areaCoordinateList.length > 0) {
                    console.log(`版面: ${page.columnName}, 文章数: ${page.areaCoordinateList.length}`);
                    
                    // 缓存该版面的所有文章
                    for (const article of page.areaCoordinateList) {
                        if (article.newsId && article.newsName) {
                            this.zzrsbArticleCache.push({
                                id: article.newsId,
                                title: article.newsName,
                                pageId: page.id,
                                pageName: page.columnName,
                                content: '' // 内容需要通过第三个API获取
                            });
                        }
                    }
                    
                    // 使用虚拟URL格式表示版面
                    pageList.push(`zzrsb://page/${page.id}`);
                }
            }

            console.log(`中国组织人事报 ${targetDate} 获取到 ${pageList.length} 个版面`);
            return pageList;

        } catch (error) {
            console.log(`获取中国组织人事报版面列表失败: ${error.message}`);
            if (error.response) {
                console.log(`响应状态: ${error.response.status}`);
                console.log(`响应数据:`, typeof error.response.data === 'string' ? 
                    error.response.data.substring(0, 500) + '...' : 
                    JSON.stringify(error.response.data, null, 2));
            }
            return [];
        }
    }

    /**
     * 获取中国组织人事报的文章列表（自定义API模式）
     */
    async getZzrsbTitleList(year, month, day, pageUrl) {
        try {
            // 从虚拟URL中提取版面ID: zzrsb://page/xxx -> xxx
            const pageId = pageUrl.split('/').pop();
            
            // 从缓存中获取该版面的文章列表
            const pageArticles = this.zzrsbArticleCache.filter(article => 
                article.pageId === pageId
            );

            const articleList = [];
            const apiConfig = this.config.apiConfig;

            // 为每篇文章获取详细内容
            for (const article of pageArticles) {
                try {
                    // 第三步：获取文章内容
                    const articleResponse = await this.axiosInstance.get(
                        `${apiConfig.articleUrl}?id=${article.id}`,
                        {
                            headers: {
                                ...apiConfig.headers,
                                'Referer': `https://www.zuzhirenshi.com/newspaper/index?newspaperId=${article.id}&newsstageId=${pageId}&newsNum=1`
                            }
                        }
                    );

                    if (articleResponse.data && articleResponse.data.code === 200 && articleResponse.data.data) {
                        const articleData = articleResponse.data.data;
                        
                        // 更新缓存中的文章内容
                        const cachedArticle = this.zzrsbArticleCache.find(a => a.id === article.id);
                        if (cachedArticle) {
                            cachedArticle.content = articleData.newContent || '';
                            cachedArticle.title = articleData.showTitle || articleData.newName || cachedArticle.title;
                            cachedArticle.author = articleData.author || '';
                        }

                        // 使用虚拟URL格式
                        articleList.push({
                            url: `zzrsb://article/${article.id}`,
                            title: article.title || '无标题'
                        });
                    }

                    // 添加延迟避免请求过快
                    await new Promise(resolve => setTimeout(resolve, 200));

                } catch (error) {
                    console.log(`获取文章 ${article.id} 内容失败: ${error.message}`);
                    continue;
                }
            }

            console.log(`中国组织人事报版面 ${pageId} 获取到 ${articleList.length} 篇文章`);
            return articleList;

        } catch (error) {
            console.log(`获取中国组织人事报文章列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取解放日报的版面列表（自定义API模式）
     */
    async getJfrbPageList(year, month, day) {
        try {
            const apiConfig = this.config.apiConfig;
            const dateStr = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
            
            // 构建API URL
            const naviUrl = apiConfig.naviUrl.replace('{date}', dateStr);
            const timestamp = Date.now();
            const fullUrl = `${naviUrl}?ver=${timestamp}`;
            
            console.log(`获取解放日报版面列表: ${fullUrl}`);
            
            const response = await this.axiosInstance.get(fullUrl, {
                headers: {
                    ...apiConfig.headers,
                    'Referer': `https://www.shobserver.com/staticsg/res/html/journal/index.html?code=jfrb&date=${dateStr}&page=01`
                }
            });

            if (!response.data || !response.data.pages) {
                console.log('获取版面列表失败:', response.data);
                return [];
            }

            // 初始化文章缓存
            if (!this.jfrbArticleCache) {
                this.jfrbArticleCache = [];
            }

            const pageList = [];
            
            // 处理每个版面
            for (const page of response.data.pages) {
                if (page.articleList && page.articleList.length > 0) {
                    console.log(`版面: ${page.pname} (${page.pnumber}), 文章数: ${page.articleList.length}`);
                    
                    // 过滤掉天气预报文章，并缓存该版面的所有文章
                    const filteredArticles = page.articleList.filter(article => 
                        !article.title.includes('天气预报')
                    );
                    
                    for (const article of filteredArticles) {
                        if (article.id && article.title) {
                            this.jfrbArticleCache.push({
                                id: article.id.toString(),
                                title: article.title,
                                author: article.author || '',
                                subtitle: article.subtitle || '',
                                introtitle: article.introtitle || '',
                                pageId: page.id.toString(),
                                pageName: page.pname,
                                pageNumber: page.pnumber,
                                date: dateStr,
                                content: '' // 内容需要通过第二个API获取
                            });
                        }
                    }
                    
                    // 使用虚拟URL格式表示版面
                    pageList.push(`jfrb://page/${page.id}/${page.pnumber}`);
                }
            }

            console.log(`解放日报 ${dateStr} 获取到 ${pageList.length} 个版面`);
            return pageList;

        } catch (error) {
            console.log(`获取解放日报版面列表失败: ${error.message}`);
            if (error.response) {
                console.log(`响应状态: ${error.response.status}`);
                console.log(`响应数据:`, typeof error.response.data === 'string' ? 
                    error.response.data.substring(0, 500) + '...' : 
                    JSON.stringify(error.response.data, null, 2));
            }
            return [];
        }
    }

    /**
     * 获取解放日报的文章列表（自定义API模式）
     */
    async getJfrbTitleList(year, month, day, pageUrl) {
        try {
            // 从虚拟URL中提取版面ID和版面号: jfrb://page/87252/01 -> 87252, 01
            const urlParts = pageUrl.split('/');
            const pageId = urlParts[urlParts.length - 2];
            const pageNumber = urlParts[urlParts.length - 1];
            
            // 从缓存中获取该版面的文章列表
            const pageArticles = this.jfrbArticleCache.filter(article => 
                article.pageId === pageId
            );

            const articleList = [];
            const apiConfig = this.config.apiConfig;
            const dateStr = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;

            // 为每篇文章获取详细内容
            for (const article of pageArticles) {
                try {
                    // 构建文章API URL
                    const articleUrl = apiConfig.articleUrl
                        .replace('{date}', dateStr)
                        .replace('{page}', pageNumber)
                        .replace('{id}', article.id);
                    
                    const timestamp = Date.now();
                    const fullUrl = `${articleUrl}?ver=${timestamp}`;
                    
                    const articleResponse = await this.axiosInstance.get(fullUrl, {
                        headers: {
                            ...apiConfig.headers,
                            'Referer': `https://www.shobserver.com/staticsg/res/html/journal/index.html?code=jfrb&date=${dateStr}&page=${pageNumber}`
                        }
                    });

                    if (articleResponse.data && articleResponse.data.article) {
                        const articleData = articleResponse.data.article;
                        
                        // 更新缓存中的文章内容
                        const cachedArticle = this.jfrbArticleCache.find(a => a.id === article.id);
                        if (cachedArticle) {
                            cachedArticle.content = articleData.content || '';
                            cachedArticle.title = articleData.title || cachedArticle.title;
                            cachedArticle.author = articleData.author || cachedArticle.author;
                            cachedArticle.subtitle = articleData.subtitle || cachedArticle.subtitle;
                        }

                        // 使用虚拟URL格式
                        articleList.push({
                            url: `jfrb://article/${article.id}`,
                            title: article.title || '无标题'
                        });
                    }

                    // 添加延迟避免请求过快
                    await new Promise(resolve => setTimeout(resolve, 200));

                } catch (error) {
                    console.log(`获取文章 ${article.id} 内容失败: ${error.message}`);
                    continue;
                }
            }

            console.log(`解放日报版面 ${pageId} 获取到 ${articleList.length} 篇文章`);
            return articleList;

        } catch (error) {
            console.log(`获取解放日报文章列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 获取中国财经报的版面列表（自定义API模式）
     */
    async getCjrbPageList(year, month, day) {
        try {
            const apiConfig = this.config.apiConfig;
            const dateStr = `${year}${month.padStart(2, '0')}${day.padStart(2, '0')}`;
            
            console.log(`获取中国财经报版面列表: ${dateStr}`);
            
            const response = await this.axiosInstance.post(apiConfig.menuUrl, 
                `docPubTime=${dateStr}`,
                {
                    headers: apiConfig.headers,
                    httpsAgent: new https.Agent({
                        rejectUnauthorized: false // 忽略SSL证书验证
                    })
                }
            );

            if (!response.data || !Array.isArray(response.data)) {
                console.log('获取版面列表失败:', response.data);
                return [];
            }

            // 初始化文章缓存
            if (!this.cjrbArticleCache) {
                this.cjrbArticleCache = [];
            }

            const pageList = [];
            
            // 处理每个版面
            for (const page of response.data) {
                if (page.ID && page.BC && page.IRCATELOG) {
                    console.log(`版面: ${page.BC} (${page.IRCATELOG})`);
                    
                    // 使用虚拟URL格式表示版面，包含版面编码和日期
                    pageList.push(`cjrb://page/${page.IRCATELOG}/${dateStr}`);
                }
            }

            console.log(`中国财经报 ${dateStr} 获取到 ${pageList.length} 个版面`);
            return pageList;

        } catch (error) {
            console.log(`获取中国财经报版面列表失败: ${error.message}`);
            if (error.response) {
                console.log(`响应状态: ${error.response.status}`);
                console.log(`响应数据:`, typeof error.response.data === 'string' ? 
                    error.response.data.substring(0, 500) + '...' : 
                    JSON.stringify(error.response.data, null, 2));
            }
            return [];
        }
    }

    /**
     * 获取中国财经报的文章列表（自定义API模式）
     */
    async getCjrbTitleList(year, month, day, pageUrl) {
        try {
            // 从虚拟URL中提取版面编码和日期: cjrb://page/01头版/20250814 -> 01头版, 20250814
            const urlParts = pageUrl.split('/');
            const pageCode = urlParts[urlParts.length - 2];
            const dateStr = urlParts[urlParts.length - 1];
            
            const apiConfig = this.config.apiConfig;
            const formattedDate = `${dateStr.substring(0, 4)}/${dateStr.substring(4, 6)}/${dateStr.substring(6, 8)}`;
            
            console.log(`获取中国财经报版面 ${pageCode} 的文章列表`);
            
            // 第二步：获取文章列表
            const response = await this.axiosInstance.post(apiConfig.detailUrl,
                `bc=${pageCode}&docpubtime=${formattedDate}`,
                {
                    headers: apiConfig.headers,
                    httpsAgent: new https.Agent({
                        rejectUnauthorized: false // 忽略SSL证书验证
                    })
                }
            );

            if (!response.data || !Array.isArray(response.data)) {
                console.log('获取文章列表失败:', response.data);
                return [];
            }

            const articleList = [];

            // 为每篇文章获取详细内容
            for (const article of response.data) {
                if (article.ZB_GUID && article.DOCTITLE) {
                    try {
                        // 第三步：获取文章内容
                        const articleResponse = await this.axiosInstance.post(apiConfig.articleUrl,
                            `guid=${article.ZB_GUID}`,
                            {
                                headers: {
                                    ...apiConfig.headers,
                                    'Referer': `http://114.118.9.73/epaper/index.html?guid=${article.ZB_GUID}`
                                },
                                httpsAgent: new https.Agent({
                                    rejectUnauthorized: false // 忽略SSL证书验证
                                })
                            }
                        );

                        if (articleResponse.data && articleResponse.data.content) {
                            const articleData = articleResponse.data;
                            
                            // 缓存文章内容
                            this.cjrbArticleCache.push({
                                id: article.ZB_GUID,
                                title: articleData.docTitle || article.DOCTITLE,
                                author: articleData.docAuthor || article.DOCAUTHOR || '',
                                subtitle: articleData.fb || '',
                                content: articleData.content || '',
                                pageCode: pageCode,
                                date: dateStr
                            });

                            // 使用虚拟URL格式
                            articleList.push({
                                url: `cjrb://article/${article.ZB_GUID}`,
                                title: article.BT || '无标题'
                            });
                        }

                        // 添加延迟避免请求过快
                        await new Promise(resolve => setTimeout(resolve, 300));

                    } catch (error) {
                        console.log(`获取文章 ${article.ZB_GUID} 内容失败: ${error.message}`);
                        continue;
                    }
                }
            }

            console.log(`中国财经报版面 ${pageCode} 获取到 ${articleList.length} 篇文章`);
            return articleList;

        } catch (error) {
            console.log(`获取中国财经报文章列表失败: ${error.message}`);
            return [];
        }
    }

    /**
     * 生成32位随机nonce字符串
     */
    generateNonce() {
        const chars = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'a', 'b', 'c', 'd', 'e', 'f', 'A', 'B', 'C', 'D', 'E'];
        let nonce = '';
        for (let i = 0; i < 32; i++) {
            nonce += chars[Math.floor(Math.random() * chars.length)];
        }
        return nonce;
    }

    /**
     * 生成人民政协报API认证参数
     */
    generateRmzxbAuth(act, param = {}) {
        const config = this.config.apiConfig;
        const ts = Math.round(Date.now() / 1000).toString();
        const nonce = this.generateNonce();
        
        // 构建认证对象
        const authObj = {
            act: act,
            ts: ts,
            nonce: nonce,
            app_key: config.appKey
        };

        // 将对象转换为查询字符串格式
        const authParams = [];
        for (const key in authObj) {
            authParams.push(`${key.toLowerCase()}=${authObj[key]}`);
        }
        
        // 排序并添加key
        const sortedParams = authParams.sort().join('&') + '&key=' + config.signKey;
        
        // 生成MD5签名
        const sign = crypto.createHash('md5').update(sortedParams).digest('hex');
        
        return {
            ts: ts,
            nonce: nonce,
            sign: sign,
            app_key: config.appKey
        };
    }

    /**
     * 获取人民政协报的版面列表（自定义API模式）
     */
    async getRmzxbPageList(year, month, day) {
        try {
            console.log(`获取人民政协报 ${year}-${month}-${day} 的版面列表`);
            
            // 初始化文章缓存
            this.rmzxbArticleCache = [];
            
            const config = this.config.apiConfig;
            
            // 第一步：获取当月所有日期的item_id
            const monthlyParam = {
                cover_format: "s",
                item_year: parseInt(year),
                item_month: parseInt(month),
                imei: config.imei,
                platform: 3,
                use_https: "1",
                version_num: "1.0.0",
                token: null,
                version: 1
            };
            
            const monthlyAuth = this.generateRmzxbAuth(config.apis.monthlyItems, monthlyParam);
            
            const monthlyResponse = await this.axiosInstance.get(config.baseUrl, {
                params: {
                    act: config.apis.monthlyItems,
                    param: JSON.stringify(monthlyParam),
                    ...monthlyAuth
                },
                headers: config.headers
            });

            if (!monthlyResponse.data || !monthlyResponse.data.result || !monthlyResponse.data.result.pub_list) {
                console.log('获取月度数据失败:', monthlyResponse.data);
                return [];
            }

            // 查找指定日期的item_id
            const targetDate = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
            let itemId = null;
            
            for (const item of monthlyResponse.data.result.pub_list) {
                if (item.pub_date === targetDate) {
                    itemId = item.item_id;
                    break;
                }
            }

            if (!itemId) {
                console.log(`人民政协报 ${targetDate} 当天没有报纸`);
                return [];
            }

            console.log(`找到人民政协报 ${targetDate} 的item_id: ${itemId}`);

            // 第二步：获取版面和文章数据
            const pageParam = {
                resource_id: "",
                item_id: itemId,
                page_id: "",
                imei: config.imei,
                platform: 3,
                use_https: "1",
                version_num: "1.0.0",
                token: null,
                version: 1
            };
            
            const pageAuth = this.generateRmzxbAuth(config.apis.pageData, pageParam);
            
            console.log(`正在获取item_id ${itemId} 的版面数据...`);
            
            const pageResponse = await this.axiosInstance.get(config.baseUrl, {
                params: {
                    act: config.apis.pageData,
                    param: JSON.stringify(pageParam),
                    ...pageAuth
                },
                headers: config.headers,
                timeout: 30000 // 增加超时时间到30秒
            });

            if (!pageResponse.data || !pageResponse.data.result) {
                console.log('获取版面数据失败:', pageResponse.data);
                return [];
            }

            const pageData = pageResponse.data.result;
            const pageList = [];

            // 处理版面数据
            if (pageData.page_list && Array.isArray(pageData.page_list)) {
                for (const page of pageData.page_list) {
                    if (page.page_id && page.page_name) {
                        // 使用虚拟URL格式表示版面
                        pageList.push(`rmzxb://page/${page.page_id}/${itemId}`);
                    }
                }
            }

            // 处理当前版面的文章数据并缓存（这是第一个版面的数据）
            if (pageData.page_info && pageData.page_info.article_list && Array.isArray(pageData.page_info.article_list)) {
                for (const article of pageData.page_info.article_list) {
                    if (article.article_id && article.article_title) {
                        // 获取文章详细内容
                        await this.fetchRmzxbArticleContent(article.article_id);
                        
                        // 添加延迟避免请求过快
                        await new Promise(resolve => setTimeout(resolve, 200));
                    }
                }
            }

            console.log(`人民政协报 ${targetDate} 获取到 ${pageList.length} 个版面，${this.rmzxbArticleCache.length} 篇文章`);
            return pageList;

        } catch (error) {
            console.log(`获取人民政协报版面列表失败: ${error.message}`);
            if (error.response) {
                console.log(`响应状态: ${error.response.status}`);
                console.log(`响应数据:`, typeof error.response.data === 'string' ? 
                    error.response.data.substring(0, 500) + '...' : 
                    JSON.stringify(error.response.data, null, 2));
            }
            return [];
        }
    }

    /**
     * 获取人民政协报文章详细内容
     */
    async fetchRmzxbArticleContent(articleId) {
        try {
            const config = this.config.apiConfig;
            
            const articleParam = {
                article_id: parseInt(articleId),
                platform: 3,
                use_https: "1",
                version_num: "1.0.0",
                token: null,
                version: 1
            };
            
            const articleAuth = this.generateRmzxbAuth(config.apis.articleInfo, articleParam);
            
            const articleResponse = await this.axiosInstance.get(config.baseUrl, {
                params: {
                    act: config.apis.articleInfo,
                    param: JSON.stringify(articleParam),
                    ...articleAuth
                },
                headers: config.headers
            });

            if (articleResponse.data && articleResponse.data.result) {
                const articleData = articleResponse.data.result;
                
                // 缓存文章内容
                const articleInfo = articleData.newspaper_article_info || articleData;
                this.rmzxbArticleCache.push({
                    id: articleId.toString(),
                    title: articleInfo.title || '',
                    content: articleInfo.content || '',
                    author: articleInfo.author || '',
                    vicetitle: articleInfo.vicetitle || '',
                    introtitle: articleInfo.introtitle || ''
                });
            }

        } catch (error) {
            console.log(`获取人民政协报文章 ${articleId} 内容失败: ${error.message}`);
        }
    }

    /**
     * 获取人民政协报的文章列表（自定义API模式）
     */
    async getRmzxbTitleList(year, month, day, pageUrl) {
        try {
            // 从虚拟URL中提取版面ID和item_id: rmzxb://page/pageId/itemId
            const urlParts = pageUrl.split('/');
            const pageId = urlParts[urlParts.length - 2];
            const itemId = urlParts[urlParts.length - 1];
            
            console.log(`获取人民政协报版面 ${pageId} 的文章列表`);
            
            const config = this.config.apiConfig;
            
            // 获取指定版面的数据
            const pageParam = {
                resource_id: "",
                item_id: itemId,
                page_id: pageId,
                imei: config.imei,
                platform: 3,
                use_https: "1",
                version_num: "1.0.0",
                token: null,
                version: 1
            };
            
            const pageAuth = this.generateRmzxbAuth(config.apis.pageData, pageParam);
            
            const pageResponse = await this.axiosInstance.get(config.baseUrl, {
                params: {
                    act: config.apis.pageData,
                    param: JSON.stringify(pageParam),
                    ...pageAuth
                },
                headers: config.headers,
                timeout: 30000
            });

            if (!pageResponse.data || !pageResponse.data.result) {
                console.log('获取版面数据失败:', pageResponse.data);
                return [];
            }

            const pageData = pageResponse.data.result;
            const articleList = [];

            // 处理该版面的文章数据
            if (pageData.page_info && pageData.page_info.article_list && Array.isArray(pageData.page_info.article_list)) {
                for (const article of pageData.page_info.article_list) {
                    if (article.magazine_article_id && article.title) {
                        // 获取文章详细内容
                        await this.fetchRmzxbArticleContent(article.magazine_article_id);
                        
                        // 添加到文章列表
                        articleList.push({
                            url: `rmzxb://article/${article.magazine_article_id}`,
                            title: article.title || '无标题'
                        });
                        
                        // 添加延迟避免请求过快
                        await new Promise(resolve => setTimeout(resolve, 200));
                    }
                }
            }

            console.log(`人民政协报版面 ${pageId} 获取到 ${articleList.length} 篇文章`);
            return articleList;

        } catch (error) {
            console.log(`获取人民政协报文章列表失败: ${error.message}`);
            return [];
        }
    }
}
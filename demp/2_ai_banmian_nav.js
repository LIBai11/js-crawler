import fs from 'fs';
import pLimit from 'p-limit';
import * as cheerio from 'cheerio';
import iconv from 'iconv-lite';
import axios from 'axios';
import ApiManager from './utils/apiManager.js';

class NewspaperSectionAnalyzer {
    constructor() {
        // 使用ApiManager替代直接的OpenAI配置
        this.apiManager = new ApiManager({
            openai: {
                apiKey: 'c6b58699-3fd3-4497-9aee-ad18e920c24d',
                baseURL: "https://ark.cn-beijing.volces.com/api/v3",
                model: "doubao-seed-1-6-250615"
            }
        });

        // 设置并发限制 - 同时最多50个请求
        this.limit = pLimit(10);
    }

    async requestOpenaiApi(modelName, messages, temperature = 0.7, topP = 1, frequencyPenalty = 0, presencePenalty = 0) {
        try {
            const prompt = messages[0].content;
            const result = await this.apiManager.callOpenAI(prompt, modelName, {
                temperature: temperature
            });

            if (result.success) {
                return { gptOut: result.content, tokens: result.tokens.total };
            } else {
                console.error(`请求发生错误: ${result.error}`);
                return null;
            }
        } catch (error) {
            console.error(`请求发生错误: ${error}`);
            return null;
        }
    }

    /**
     * 解析并拼接完整的URL
     * @param {string} href - a标签中的href属性值
     * @param {string} baseUrl - 当前页面的完整URL
     * @returns {string} 拼接后的完整URL
     */
    resolveUrl(href, baseUrl) {
        if (!href || !baseUrl) {
            return '';
        }

        try {
            // 如果href已经是完整的URL（包含协议），直接返回
            if (href.match(/^https?:\/\//)) {
                return href;
            }

            // 创建基础URL对象
            const base = new URL(baseUrl);

            // 处理不同类型的href
            if (href.startsWith('//')) {
                // 协议相对URL，例如 //example.com/path
                return base.protocol + href;
            } else if (href.startsWith('/')) {
                // 根路径相对URL，例如 /path/to/page
                return `${base.protocol}//${base.host}${href}`;
            } else if (href.startsWith('#')) {
                // 锚点链接，相对于当前页面
                const currentUrl = baseUrl.split('#')[0]; // 移除现有的锚点
                return currentUrl + href;
            } else if (href.startsWith('?')) {
                // 查询参数，相对于当前页面
                const currentUrl = baseUrl.split('?')[0].split('#')[0]; // 移除现有的查询参数和锚点
                return currentUrl + href;
            } else {
                // 相对路径，例如 ./page.html, page.html, ../page.html
                // 使用URL构造函数自动处理相对路径
                const resolvedUrl = new URL(href, baseUrl);
                return resolvedUrl.href;
            }
        } catch (error) {
            console.error(`URL解析错误 - href: ${href}, baseUrl: ${baseUrl}, error: ${error.message}`);
            return '';
        }
    }

    /**
     * 检测和转换编码
     */
    detectAndConvertEncoding(buffer, contentType = '') {
        // 检查Content-Type中的charset
        const charsetMatch = contentType.match(/charset=([^;]+)/i);
        if (charsetMatch) {
            const charset = charsetMatch[1].toLowerCase();
            if (charset === 'gbk' || charset === 'gb2312') {
                return iconv.decode(buffer, 'gbk');
            }
            if (charset === 'utf-8') {
                return buffer.toString('utf8');
            }
        }

        // 尝试从HTML内容中检测编码
        const htmlString = buffer.toString('utf8');
        const metaCharsetMatch = htmlString.match(/<meta[^>]+charset=['"]*([^'">\s]+)/i);
        if (metaCharsetMatch) {
            const charset = metaCharsetMatch[1].toLowerCase();
            if (charset === 'gbk' || charset === 'gb2312') {
                return iconv.decode(buffer, 'gbk');
            }
        }

        // 检测是否包含中文乱码特征
        if (htmlString.includes('�') || /[\u00C0-\u00FF]{2,}/.test(htmlString)) {
            try {
                return iconv.decode(buffer, 'gbk');
            } catch (e) {
                return buffer.toString('utf8');
            }
        }

        return buffer.toString('utf8');
    }

    /**
     * 生成 CSS 选择器路径
     */
    getCssSelectorPath(element, $) {
        const path = [];
        let current = element;

        while (current && current.length > 0 && current[0].type === 'tag') {
            let selector = current[0].name;

            // 如果有id，优先使用id
            if (current.attr('id')) {
                selector += `#${current.attr('id')}`;
                path.unshift(selector);
                break;
            }

            // 如果有class，添加前几个class
            if (current.attr('class')) {
                const classes = current.attr('class').split(/\s+/).filter(cls => cls && !cls.startsWith('_') && cls.length > 2);
                if (classes.length > 0) {
                    selector += '.' + classes.slice(0, 2).join('.');
                }
            }

            path.unshift(selector);
            current = current.parent();

            // 避免无限循环，最多追溯10层
            if (path.length >= 10) break;
        }

        return path.join(' > ');
    }

    /**
     * 检查href是否有效
     */
    isValidHref(href) {
        if (!href) return false;
        if (href.startsWith('javascript:')) return false;
        if (href === '#') return false;
        if (href.startsWith('mailto:')) return false;
        if (href.startsWith('tel:')) return false;
        return true;
    }

    /**
     * 分析单个链接页面，统计selector出现频率
     */
    async analyzeLinkForSelectors(linkUrl, baseUrl) {
        try {
            const response = await axios.get(linkUrl, {
                timeout: 10000,
                responseType: 'arraybuffer',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
                }
            });

            const contentType = response.headers['content-type'] || '';
            const htmlContent = this.detectAndConvertEncoding(Buffer.from(response.data), contentType);

            const $ = cheerio.load(htmlContent);
            const selectorCounts = {};

            // 收集所有带有 href 和文本的 a 标签，统计CSS路径频率
            $('a').each((index, element) => {
                const $element = $(element);
                const href = $element.attr('href');
                const title = $element.text().trim();

                if (this.isValidHref(href) && title) {
                    const cssPath = this.getCssSelectorPath($element, $);
                    if (cssPath) {
                        selectorCounts[cssPath] = (selectorCounts[cssPath] || 0) + 1;
                    }
                }
            });

            return selectorCounts;
        } catch (error) {
            console.error(`分析链接选择器失败: ${linkUrl}, 错误: ${error.message}`);
            return {};
        }
    }

    /**
     * 为报纸的链接生成linkPath（出现频率最高的selector）
     */
    async generateLinkPath(newspaper) {
        if (!newspaper.links || newspaper.links.length === 0) {
            return null;
        }

        console.log(`  🔍 分析 ${newspaper.newspaper} 的链接选择器...`);

        const allSelectorCounts = {};
        const maxLinksToAnalyze = Math.min(5, newspaper.links.length); // 最多分析5个链接

        // 分析前几个链接的选择器
        for (let i = 0; i < maxLinksToAnalyze; i++) {
            const link = newspaper.links[i];
            if (link.url) {
                console.log(`    分析链接 ${i + 1}/${maxLinksToAnalyze}: ${link.text}`);
                const selectorCounts = await this.analyzeLinkForSelectors(link.url, newspaper.url);

                // 合并选择器计数
                for (const [selector, count] of Object.entries(selectorCounts)) {
                    allSelectorCounts[selector] = (allSelectorCounts[selector] || 0) + count;
                }

                // 避免请求过于频繁
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
        }

        // 找出出现频率最高的选择器
        if (Object.keys(allSelectorCounts).length > 0) {
            const sortedSelectors = Object.entries(allSelectorCounts)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5); // 取前5个最常见的选择器

            const mostFrequentSelector = sortedSelectors[0];
            console.log(`    📊 最常见的选择器: ${mostFrequentSelector[0]} (出现${mostFrequentSelector[1]}次)`);

            return {
                linkPath: mostFrequentSelector[0],
                frequency: mostFrequentSelector[1],
                selectorStats: sortedSelectors
            };
        }

        return null;
    }

    async analyzeNewspaperSection(linkText) {
        const prompt = `
分析这个链接文本，判断它是否是传统的报纸版面名称。

报纸版面的特征：
- 传统版面：如头版、要闻、时政、财经、体育、文化、社会、国际、评论等
- 带序号版面：如"01版"、"A1版"、"第一版"等
- 专题版面：如"今日关注"、"本埠新闻"、"深度报道"等

非报纸版面的特征：
- 网站功能：如首页、关于我们、联系我们、登录、注册
- 商业内容：如广告、招聘、服务、产品
- 具体新闻标题：通常较长且描述具体事件
- 无关链接：如搜索、帮助、RSS等

链接文本：${linkText}

请直接回答：报纸版面 或 网站普通链接
`;
        const messages = [{ role: "user", content: prompt }];
        const resGpt = await this.requestOpenaiApi("doubao-seed-1-6-250615", messages);
        return resGpt;
    }

    // 并发分析单个链接
    async analyzeLink(link, linkIndex, totalLinks, newspaperName) {
        return this.limit(async () => {
            try {
                console.log(`  [${newspaperName}] 链接${linkIndex + 1}/${totalLinks}: ${link.text}`);

                const result = await this.analyzeNewspaperSection(link.text);

                if (result && result.gptOut) {
                    const isValid = result.gptOut.trim().includes("报纸版面");

                    console.log(`  [${newspaperName}] 链接${linkIndex + 1}/${totalLinks}: ${isValid ? '✓ 报纸版面' : '✗ 普通链接'} - ${link.text}`);

                    return {
                        link,
                        isValid
                    };
                } else {
                    console.log(`  [${newspaperName}] 链接${linkIndex + 1}/${totalLinks}: API调用失败，保留原链接`);
                    return {
                        link,
                        isValid: true // 失败时保留
                    };
                }
            } catch (error) {
                console.error(`  [${newspaperName}] 链接${linkIndex + 1}/${totalLinks} 分析出错: ${error.message}`);
                return {
                    link,
                    isValid: true // 出错时保留
                };
            }
        });
    }

    async filterValidSections() {
        const linksStr = fs.readFileSync('newspaper_links_result.json', 'utf8');
        const data = JSON.parse(linksStr);
        const newspapers = data.results.filter(v => v.links.length);

        console.log(`开始使用大模型并发分析 ${newspapers.length} 个报纸的版面链接...`);
        console.log(`并发数设置: 50个同时请求，报纸间也并发处理`);
        console.log('='.repeat(60));

        const startTime = Date.now();

        // 并发处理所有报纸
        const newspaperPromises = newspapers.map(async (newspaper) => {
            console.log(`\n正在分析: ${newspaper.newspaper} (${newspaper.links.length}个链接)`);

            // 并发分析所有链接
            const linkPromises = newspaper.links.map((link, index) =>
                this.analyzeLink(link, index, newspaper.links.length, newspaper.newspaper)
            );

            const linkResults = await Promise.all(linkPromises);

            // 收集有效链接
            const validLinks = linkResults
                .filter(result => result.isValid)
                .map(result => result.link);

            // 为有效链接拼接完整URL
            const linksWithUrls = validLinks.map(link => ({
                ...link,
                url: this.resolveUrl(link.href, newspaper.url)
            }));

            // 根据href去重
            const uniqueLinks = [];
            const seenHrefs = new Set();

            for (const link of linksWithUrls) {
                if (!seenHrefs.has(link.href)) {
                    seenHrefs.add(link.href);
                    uniqueLinks.push(link);
                }
            }

            console.log(`  📝 ${newspaper.newspaper}: 拼接URL ${linksWithUrls.length} 个，去重后 ${uniqueLinks.length} 个链接`);

            // 生成linkPath（出现频率最高的selector）
            let linkPathInfo = null;
            if (uniqueLinks.length > 0) {
                linkPathInfo = await this.generateLinkPath({
                    ...newspaper,
                    links: uniqueLinks
                });
            }

            const newspaperResult = {
                ...newspaper,
                // linksCount: uniqueLinks.length,
                links: uniqueLinks,
                // originalLinksCount: newspaper.links.length
            };

            // 将linkPath信息添加到newspaper同级
            if (linkPathInfo) {
                newspaperResult.linkPath = linkPathInfo.linkPath;
                // newspaperResult.linkPathFrequency = linkPathInfo.frequency;
                // newspaperResult.selectorStats = linkPathInfo.selectorStats;
                console.log(`  🎯 ${newspaper.newspaper}: 已生成linkPath: ${linkPathInfo.linkPath} (频率: ${linkPathInfo.frequency})`);
            } else {
                console.log(`  ⚠️  ${newspaper.newspaper}: 未能生成linkPath`);
            }

            console.log(`  ${newspaper.newspaper}: 原有${newspaper.links.length}个链接，筛选后${uniqueLinks.length}个`);

            return newspaperResult;
        });

        const filteredResults = await Promise.all(newspaperPromises);

        const processingTime = ((Date.now() - startTime) / 1000).toFixed(1);

        // 保存筛选结果
        const filteredData = {
            ...data,
            // totalLinks: filteredResults.reduce((sum, item) => sum + item.linksCount, 0),
            // originalTotalLinks: data.totalLinks,
            results: filteredResults,
            // filterTime: new Date().toISOString(),
            // filterMethod: 'ai-based-concurrent-individual-links-with-url-and-linkpath',
            // concurrentLimit: 50,
            // processingTimeSeconds: parseFloat(processingTime)
        };

        fs.writeFileSync('newspaper_links_ai_filtered.json', JSON.stringify(filteredData, null, 2));

        console.log('\n' + '='.repeat(60));
        console.log('🎉 大模型并发筛选、URL拼接和linkPath生成完成！');
        console.log(`⏱️  总处理时间: ${processingTime}秒`);
        console.log(`📊 原始链接总数: ${data.totalLinks}`);
        console.log(`✅ 筛选后链接总数: ${filteredData.totalLinks}`);
        console.log(`📈 筛选率: ${((filteredData.totalLinks / data.totalLinks) * 100).toFixed(2)}%`);
        console.log(`🔗 已为所有链接拼接完整URL`);
        console.log(`🎯 已为报纸生成linkPath（最常见的选择器）`);
        console.log(`🚀 高并发处理：50个链接同时请求，报纸间也并发！`);
        console.log(`💾 结果已保存到 newspaper_links_ai_filtered.json`);

        // 显示linkPath统计
        const newspapersWithLinkPath = filteredResults.filter(r => r.linkPath);
        console.log(`\n📈 linkPath生成统计:`);
        console.log(`成功生成linkPath的报纸: ${newspapersWithLinkPath.length}/${filteredResults.length}`);
        if (newspapersWithLinkPath.length > 0) {
            console.log(`\n🎯 示例linkPath:`);
            newspapersWithLinkPath.slice(0, 3).forEach((result, index) => {
                console.log(`[${index + 1}] ${result.newspaper}:`);
                console.log(`  linkPath: ${result.linkPath}`);
                console.log(`  频率: ${result.linkPathFrequency}`);
            });
        }

        return filteredResults;
    }
}

// 运行分析
const analyzer = new NewspaperSectionAnalyzer();
analyzer.filterValidSections();

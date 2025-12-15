import fs from 'fs';
import * as cheerio from 'cheerio';
import path from 'path';
import { fileURLToPath } from 'url';
import iconv from 'iconv-lite';
import ApiManager from './utils/apiManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class TitleContentAnalyzer {
    constructor(options = {}) {
        // 使用ApiManager替代直接的OpenAI配置
        this.apiManager = new ApiManager({
            openai: {
                apiKey: 'c6b58699-3fd3-4497-9aee-ad18e920c24d',
                baseURL: "https://ark.cn-beijing.volces.com/api/v3",
                model: "doubao-seed-1-6-250615"
            }
        });


        // 并行处理配置
        this.config = {
            parallelMode: true,
            concurrency: 5,  // 降低并发数量
            maxLinksPerNewspaper: 3,
            maxArticlesPerLink: 5,
            ...options,
            outputFile: 'newspaper_title_content_paths.json'
        };

        console.log(`🔧 分析器配置:`);
        console.log(`  ⚡ 并行模式: ${this.config.parallelMode ? '启用' : '禁用'}`);
        console.log(`  🔢 并发数量: ${this.config.concurrency}`);
        console.log(`  🔗 每报纸链接数: ${this.config.maxLinksPerNewspaper}`);
        console.log(`  📄 每链接文章数: ${this.config.maxArticlesPerLink}`);
    }

    /**
     * 批量处理函数，控制并发数量
     */
    async processBatch(items, processor, concurrency = 5) {
        const results = [];
        for (let i = 0; i < items.length; i += concurrency) {
            const batch = items.slice(i, i + concurrency);
            const batchPromises = batch.map(processor);
            const batchResults = await Promise.all(batchPromises);
            results.push(...batchResults);
        }
        return results;
    }

    async requestOpenaiApi(modelName, messages, temperature = 0.7) {
        try {
            const prompt = messages[0].content;
            const result = await this.apiManager.callOpenAI(prompt, modelName, {
                temperature: temperature
            });

            if (result.success) {
                return { gptOut: result.content, tokens: result.tokens.total };
            } else {
                console.error(`AI API请求发生错误: ${result.error}`);
                return null;
            }
        } catch (error) {
            console.error(`AI API请求发生错误: ${error.message}`);
            return null;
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
        // 【修正】 .includes('') 永远为 true, 修正为乱码符号 ''
        if (htmlString.includes('') || /[\u00C0-\u00FF]{2,}/.test(htmlString)) {
            try {
                return iconv.decode(buffer, 'gbk');
            } catch (e) {
                return buffer.toString('utf8');
            }
        }

        return buffer.toString('utf8');
    }

    /**
     * 解析并拼接完整的URL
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
     * 清洗HTML内容，移除无用的标签和属性
     */
    cleanHtml(htmlContent) {
        const $ = cheerio.load(htmlContent);

        // 移除script、style、noscript等无用标签
        $('script, style, noscript, link, meta').remove();

        // 移除注释
        $('*').contents().filter(function () {
            return this.type === 'comment';
        }).remove();

        // 保留有用的属性，移除其他属性
        $('*').each(function () {
            const $elem = $(this);
            const tagName = this.name;

            // 获取所有属性
            const attributes = this.attribs || {};
            const keysToRemove = [];

            for (const attr in attributes) {
                // 保留的属性：class, id, href, src, alt
                if (!['class', 'id', 'href', 'src', 'alt'].includes(attr)) {
                    keysToRemove.push(attr);
                }
            }

            // 移除不需要的属性
            keysToRemove.forEach(attr => {
                $elem.removeAttr(attr);
            });
        });

        // 移除空的标签（除了img、input等自闭合标签）
        const selfClosingTags = ['img', 'input', 'br', 'hr', 'meta', 'link'];
        $('*').each(function () {
            const $elem = $(this);
            const tagName = this.name;

            if (!selfClosingTags.includes(tagName) &&
                $elem.text().trim() === '' &&
                $elem.children().length === 0) {
                $elem.remove();
            }
        });

        return $.html();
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

            // 避免无限循环，最多追溯8层
            if (path.length >= 20) break;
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
     * 增强的错误日志记录器
     */
    logNetworkError(error, context) {
        console.error(`    ❌ ${context} 失败: ${error.message}`);
        if (error.response) {
            // 请求已发出，服务器用状态码响应
            console.error(`      - 状态码: ${error.response.status} ${error.response.statusText}`);
            console.error(`      - 服务器响应:`, error.response.data);
        } else if (error.request) {
            // 请求已发出，但没有收到响应
            console.error('      - 无响应: 请求已发出但未收到服务器响应。请检查代理设置、网络连接和防火墙。');
            console.error(`      - 请求详情:`, error.request.path);
        } else {
            // 设置请求时发生了一些事情，触发了错误
            console.error('      - 请求设置错误:', error.message);
        }
    }


    /**
     * 从链接页面获取文章链接
     */
    async getArticleLinksFromPage(linkUrl, titlePath, baseUrl) {
        console.log(`🔄 开始处理链接: ${linkUrl}`);
        const maxRetries = 3;
        for (let retry = 0; retry < maxRetries; retry++) {
            try {
                console.log(`    🌐 访问链接页面: ${linkUrl}${retry > 0 ? ` (重试 ${retry}/${maxRetries - 1})` : ''}`);

                const result = await this.apiManager.callJina(linkUrl, {
                    returnFormat: 'html',
                    timeout: 60000
                });

                if (!result.success) {
                    throw new Error(`Jina API调用失败: ${result.error}`);
                }

                const htmlContent = result.content;
                const $ = cheerio.load(htmlContent);
                const articleLinks = [];

                if (titlePath) {
                    console.log(`    🎯 使用titlePath: ${titlePath}`);
                    $(titlePath).each((index, element) => {
                        let $element = $(element);
                        if ($element[0].name !== 'a') {
                            const $link = $element.find('a');
                            if ($link.length > 0) {
                                $element = $link.first();
                            }
                        }
                        if (!$element.length) return;
                        const href = $element.attr('href');
                        const text = $element.text().trim();
                        if (this.isValidHref(href) && text && text.length > 5) {
                            const fullUrl = this.resolveUrl(href, linkUrl);
                            if (fullUrl) {
                                articleLinks.push({
                                    href: href,
                                    url: fullUrl,
                                    text: text,
                                    selector: this.getCssSelectorPath($element, $)
                                });
                            }
                        }
                    });
                } else {
                    console.log(`    🔍 未找到titlePath，搜索所有a标签`);
                    $('a').each((index, element) => {
                        const $element = $(element);
                        const href = $element.attr('href');
                        const text = $element.text().trim();
                        if (this.isValidHref(href) && text && text.length > 5 && /[\u4e00-\u9fff]/.test(text)) {
                            const fullUrl = this.resolveUrl(href, linkUrl);
                            if (fullUrl) {
                                articleLinks.push({
                                    href: href,
                                    url: fullUrl,
                                    text: text,
                                    selector: this.getCssSelectorPath($element, $)
                                });
                            }
                        }
                    });
                }
                console.log(`    📝 找到 ${articleLinks.length} 个文章链接`);
                return articleLinks.slice(0, 10);

            } catch (error) {
                // 【增强】使用新的日志记录器
                this.logNetworkError(error, `获取文章链接 (重试 ${retry}/${maxRetries - 1})`);
                if (retry === maxRetries - 1) {
                    return [];
                }
                await new Promise(resolve => setTimeout(resolve, 5000 * (retry + 1)));
            }
        }
        return [];
    }

    /**
     * 分析单篇文章的标题内容路径
     */
    async analyzeArticleTitleContentPath(articleUrl) {
        const maxRetries = 2;
        for (let retry = 0; retry < maxRetries; retry++) {
            try {
                console.log(`      📖 分析文章: ${articleUrl}${retry > 0 ? ` (重试 ${retry}/${maxRetries - 1})` : ''}`);

                const result = await this.apiManager.callJina(articleUrl, {
                    returnFormat: 'html',
                    timeout: 60000
                });

                if (!result.success) {
                    throw new Error(`Jina API调用失败: ${result.error}`);
                }

                const htmlContent = result.content;
                const cleanedHtml = this.cleanHtml(htmlContent);
                const prompt = `
分析这个新闻文章HTML页面，找出文章标题和正文内容的CSS选择器路径。
请仔细分析HTML结构，识别出：
1. 文章标题的CSS选择器路径 (title_path)
2. 文章正文内容的CSS选择器路径 (content_path)
注意：
- 标题通常在h1, h2, h3标签中，或者在class包含title, headline等的元素中
- 正文内容通常在article, .content, .article-content, .post-content等元素中
- 选择器路径要尽可能具体和稳定
- 如果有多个候选路径，选择最合适的一个
HTML内容（已清洗）：
${cleanedHtml}
请按以下JSON格式回答：
{
  "title_path": "具体的CSS选择器路径",
  "content_path": "具体的CSS选择器路径",
  "confidence": "high/medium/low"
}
`;
                const messages = [{ role: "user", content: prompt }];
                const result2 = await this.requestOpenaiApi("doubao-seed-1-6-250615", messages);
                if (result2 && result2.gptOut) {
                    try {
                        const jsonMatch = result2.gptOut.match(/\{[\s\S]*\}/);
                        if (jsonMatch) {
                            const analysis = JSON.parse(jsonMatch[0]);
                            console.log(`      ✅ 分析完成: title=${analysis.title_path}, content=${analysis.content_path}`);
                            return analysis;
                        }
                    } catch (e) {
                        console.log(`      ⚠️  JSON解析失败，尝试文本解析`);
                    }
                    const titleMatch = result.gptOut.match(/title[_-]?path['":\s]*([^,\n}"']+)/i);
                    const contentMatch = result.gptOut.match(/content[_-]?path['":\s]*([^,\n}"']+)/i);
                    if (titleMatch && contentMatch) {
                        const analysis = {
                            title_path: titleMatch[1].trim().replace(/['"]/g, ''),
                            content_path: contentMatch[1].trim().replace(/['"]/g, ''),
                            confidence: "medium"
                        };
                        console.log(`      ✅ 文本解析完成: title=${analysis.title_path}, content=${analysis.content_path}`);
                        return analysis;
                    }
                }
                console.log(`      ❌ AI分析失败`);
                return null;

            } catch (error) {
                // 【增强】使用新的日志记录器
                this.logNetworkError(error, `文章分析 (重试 ${retry}/${maxRetries - 1})`);
                if (retry === maxRetries - 1) {
                    return null;
                }
                await new Promise(resolve => setTimeout(resolve, 3000 * (retry + 1)));
            }
        }
        return null;
    }

    /**
     * 分析单个报纸的title_content_path（并行模式）
     */
    async analyzeNewspaper(newspaper) {
        console.log(`\n🗞️  开始分析: ${newspaper.newspaper}`);
        console.log(`  📊 链接数量: ${newspaper.links.length}`);
        console.log(`  🎯 titlePath: ${newspaper.titlePath || '未设置'}`);
        console.log(`  📈 titlePath分析: ${newspaper.titlePathAnalysis || '无分析信息'}`);

        if (!newspaper.links || newspaper.links.length === 0) {
            console.log(`  ⚠️  没有可分析的链接`);
            return null;
        }

        if (!newspaper.titlePath) {
            console.log(`  ⚠️  没有titlePath，跳过分析`);
            return null;
        }

        console.log(`  🔧 开始进入分析逻辑...`);

        const titleContentAnalyses = [];
        const maxLinksToAnalyze = Math.min(this.config.maxLinksPerNewspaper, newspaper.links.length);

        if (this.config.parallelMode) {
            console.log(`  🚀 进入并行模式分析...`);
            const linkTasks = [];
            for (let i = 0; i < maxLinksToAnalyze; i++) {
                const link = newspaper.links[i];
                console.log(`  🔗 准备分析链接 ${i + 1}/${maxLinksToAnalyze}: ${link.text}`);

                const linkTask = async () => {
                    console.log(`    🔄 开始处理链接 ${i + 1}: ${link.url.slice(0, 50)}...`);
                    const articleLinks = await this.getArticleLinksFromPage(
                        link.url,
                        newspaper.titlePath,
                        newspaper.url
                    );

                    if (articleLinks.length === 0) {
                        console.log(`    ⚠️  链接 ${i + 1} 未找到文章链接`);
                        return [];
                    }

                    const maxArticlesToAnalyze = Math.min(this.config.maxArticlesPerLink, articleLinks.length);
                    console.log(`    📚 链接 ${i + 1} 并行分析前 ${maxArticlesToAnalyze} 篇文章`);

                    const articleTasks = articleLinks.slice(0, maxArticlesToAnalyze).map((article, j) =>
                        async () => {
                            console.log(`      📄 文章 ${j + 1}/${maxArticlesToAnalyze}: ${article.text.slice(0, 30)}...`);

                            const analysis = await this.analyzeArticleTitleContentPath(article.url);
                            if (analysis) {
                                return {
                                    articleUrl: article.url,
                                    articleTitle: article.text,
                                    linkIndex: i,
                                    articleIndex: j,
                                    ...analysis
                                };
                            }
                            return null;
                        }
                    );

                    const articleResults = await this.processBatch(articleTasks, task => task(), this.config.concurrency);
                    return articleResults.filter(result => result !== null);
                };
                linkTasks.push(linkTask);
            }
            try {
                const allLinkResults = await this.processBatch(linkTasks, task => task(), this.config.concurrency);
                console.log('📦 所有链接处理完成，聚合结果:', allLinkResults);
                allLinkResults.forEach(linkResults => {
                    titleContentAnalyses.push(...linkResults);
                });
            } catch (error) {
                console.error(`❌ 在并行分析链接时发生严重错误: ${error.message}`, error.stack);
            }

        } else {
            // 串行模式逻辑
            for (let i = 0; i < maxLinksToAnalyze; i++) {
                const link = newspaper.links[i];
                console.log(`  🔗 分析链接 ${i + 1}/${maxLinksToAnalyze}: ${link.text}`);
                const articleLinks = await this.getArticleLinksFromPage(
                    link.url,
                    newspaper.titlePath,
                    newspaper.url
                );

                if (articleLinks.length === 0) {
                    console.log(`    ⚠️  未找到文章链接`);
                    continue;
                }

                const maxArticlesToAnalyze = Math.min(this.config.maxArticlesPerLink, articleLinks.length);
                console.log(`    📚 分析前 ${maxArticlesToAnalyze} 篇文章`);

                for (let j = 0; j < maxArticlesToAnalyze; j++) {
                    const article = articleLinks[j];
                    console.log(`      📄 文章 ${j + 1}/${maxArticlesToAnalyze}: ${article.text.slice(0, 30)}...`);
                    const analysis = await this.analyzeArticleTitleContentPath(article.url);
                    if (analysis) {
                        titleContentAnalyses.push({
                            articleUrl: article.url,
                            articleTitle: article.text,
                            linkIndex: i,
                            articleIndex: j,
                            ...analysis
                        });
                    }
                    await new Promise(resolve => setTimeout(resolve, 2000));
                }
                await new Promise(resolve => setTimeout(resolve, 3000));
            }
        }

        if (titleContentAnalyses.length === 0) {
            console.log(`  ❌ 没有成功分析的文章`);
            return null;
        }

        // 统计逻辑
        const titlePathCounts = {};
        const contentPathCounts = {};
        titleContentAnalyses.forEach(analysis => {
            if (analysis.title_path) {
                titlePathCounts[analysis.title_path] = (titlePathCounts[analysis.title_path] || 0) + 1;
            }
            if (analysis.content_path) {
                contentPathCounts[analysis.content_path] = (contentPathCounts[analysis.content_path] || 0) + 1;
            }
        });

        const sortedTitlePaths = Object.entries(titlePathCounts).sort((a, b) => b[1] - a[1]);
        const sortedContentPaths = Object.entries(contentPathCounts).sort((a, b) => b[1] - a[1]);

        const result = {
            newspaper: newspaper.newspaper,
            url: newspaper.url,
            linksAnalyzed: maxLinksToAnalyze,
            links: newspaper.links,
            articlesAnalyzed: titleContentAnalyses.length,
            titlePath: sortedTitlePaths.length > 0 ? sortedTitlePaths[0][0] : null,
            titlePathFrequency: sortedTitlePaths.length > 0 ? sortedTitlePaths[0][1] : 0,
            contentPath: sortedContentPaths.length > 0 ? sortedContentPaths[0][0] : null,
            contentPathFrequency: sortedContentPaths.length > 0 ? sortedContentPaths[0][1] : 0,
            titlePathStats: sortedTitlePaths,
            contentPathStats: sortedContentPaths,
            allAnalyses: titleContentAnalyses,
            timestamp: new Date().toISOString()
        };

        console.log(`  ✅ ${newspaper.newspaper} 分析完成 (${this.config.parallelMode ? '并行' : '串行'}模式):`);
        console.log(`    📊 分析了 ${result.articlesAnalyzed} 篇文章`);
        console.log(`    🎯 最佳titlePath: ${result.titlePath} (出现${result.titlePathFrequency}次)`);
        console.log(`    📝 最佳contentPath: ${result.contentPath} (出现${result.contentPathFrequency}次)`);

        return result;
    }

    /**
     * 主函数：分析所有报纸的title_content_path（并行模式）
     */
    async analyzeTitleContentPaths() {
        try {
            const dataPath = path.join(__dirname, 'newspaper_links_with_title_path.json');
            const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

            const newspapersWithTitlePath = data.results.filter(newspaper =>
                newspaper.links &&
                newspaper.links.length > 0 &&
                newspaper.titlePath
            ).slice(0, this.config.maxNewspapersToTest || data.results.length);

            console.log(`🚀 开始分析 ${newspapersWithTitlePath.length} 个有titlePath的报纸`);
            console.log(`📋 分析策略: 使用titlePath定位文章链接，分析前${this.config.maxLinksPerNewspaper}个链接，每个链接分析前${this.config.maxArticlesPerLink}篇文章`);
            console.log(`⚡ 处理模式: ${this.config.parallelMode ? '并行模式' : '串行模式'}`);
            if (this.config.parallelMode) {
                console.log(`🔢 并发限制: 最多同时处理 ${this.config.concurrency} 个任务`);
            }
            console.log('='.repeat(80));

            const startTime = Date.now();
            let completedCount = 0;
            let successfulResults = [];

            if (this.config.parallelMode) {
                const analyzePromises = newspapersWithTitlePath.map((newspaper, index) =>
                    async () => {
                        try {
                            console.log(`\n[${index + 1}/${newspapersWithTitlePath.length}] 🔄 开始分析: ${newspaper.newspaper}`);
                            const result = await this.analyzeNewspaper(newspaper);
                            completedCount++;
                            if (result) {
                                console.log(`  ✅ [${completedCount}/${newspapersWithTitlePath.length}] ${newspaper.newspaper} 分析完成`);
                                return result;
                            } else {
                                console.log(`  ❌ [${completedCount}/${newspapersWithTitlePath.length}] ${newspaper.newspaper} 分析失败`);
                                return null;
                            }
                        } catch (error) {
                            console.error(`  ❌ [${++completedCount}/${newspapersWithTitlePath.length}] ${newspaper.newspaper} 分析出错: ${error.message}`);
                            return null;
                        }
                    }
                );

                console.log(`\n🚀 启动 ${analyzePromises.length} 个并行任务...`);
                try {
                    const results = await this.processBatch(analyzePromises, task => task(), this.config.concurrency);
                    successfulResults = results.filter(result => result !== null);
                } catch (error) {
                    console.error(`❌ 并行处理过程中出现错误: ${error.message}`);
                    successfulResults = [];
                }
            } else {
                for (let i = 0; i < newspapersWithTitlePath.length; i++) {
                    const newspaper = newspapersWithTitlePath[i];
                    console.log(`\n[${i + 1}/${newspapersWithTitlePath.length}] 正在分析: ${newspaper.newspaper}`);
                    const result = await this.analyzeNewspaper(newspaper);
                    if (result) {
                        successfulResults.push(result);
                    } else {
                        console.log(`  ❌ ${newspaper.newspaper} 分析失败`);
                    }
                    console.log(`  ⏱️  已完成 ${i + 1}/${newspapersWithTitlePath.length}`);
                    if (i < newspapersWithTitlePath.length - 1) {
                        await new Promise(resolve => setTimeout(resolve, 5000));
                    }
                }
            }

            const processingTime = ((Date.now() - startTime) / 1000).toFixed(1);

            // 简化输出格式，只保留必要字段
            const simplifiedResults = successfulResults.map(result => ({
                name: result.newspaper,
                url: result.url,
                links: result.links,
                titlePath: result.titlePath,
                contentPath: result.contentPath
            }));

            const outputData = simplifiedResults;
            const outputPath = path.join(__dirname, 'newspaper_title_content_paths.json');
            fs.writeFileSync(outputPath, JSON.stringify(outputData, null, 2), 'utf8');

            console.log('\n' + '='.repeat(80));
            console.log(`🎉 title_content_path分析完成！(${this.config.parallelMode ? '并行' : '串行'}模式)`);
            console.log(`⏱️  总处理时间: ${processingTime}秒`);
            console.log(`📊 处理报纸数: ${newspapersWithTitlePath.length}`);
            console.log(`✅ 成功分析: ${successfulResults.length}`);
            console.log(`❌ 分析失败: ${newspapersWithTitlePath.length - successfulResults.length}`);
            if (this.config.parallelMode) {
                console.log(`⚡ 并发设置: ${this.config.concurrency} 个并发任务`);
            }
            console.log(`💾 结果已保存到: ${outputPath}`);

            const validResults = simplifiedResults.filter(r => r.titlePath && r.contentPath);
            if (validResults.length > 0) {
                console.log(`\n📈 成功案例 (${validResults.length}个):`);
                validResults.slice(0, 3).forEach((result, index) => {
                    console.log(`[${index + 1}] ${result.name}:`);
                    console.log(`  📋 titlePath: ${result.titlePath}`);
                    console.log(`  📝 contentPath: ${result.contentPath}`);
                });
            }
            return outputData;

        } catch (error) {
            console.error('程序执行出错:', error);
        }
    }
}

// 运行分析 - 并行模式配置
const analyzerConfig = {
    parallelMode: true,           // 启用并行模式
    concurrency: 2,              // 并发数量
    maxLinksPerNewspaper: 10,      // 每个报纸最多分析的链接数
    maxArticlesPerLink: 10,        // 每个链接最多分析的文章数
};

console.log('🚀 启动并行模式分析器...');
const analyzer = new TitleContentAnalyzer(analyzerConfig);

// 使用立即执行的异步函数来等待分析完成
(async () => {
    try {
        await analyzer.analyzeTitleContentPaths();
    } catch (error) {
        console.error('❌ 分析过程出错:', error);
    }
})();

// 串行模式示例（如需要）：
// const serialAnalyzer = new TitleContentAnalyzer({ parallelMode: false });
// serialAnalyzer.analyzeTitleContentPaths();

export { TitleContentAnalyzer };


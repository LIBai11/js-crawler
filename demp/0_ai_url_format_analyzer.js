import fs from 'fs';
import pLimit from 'p-limit';
import ApiManager from './utils/apiManager.js';

class AIUrlFormatAnalyzer {
    constructor() {
        // 使用ApiManager替代直接的OpenAI配置
        this.apiManager = new ApiManager({
            openai: {
                apiKey: 'AIzaSyDpaiUWzTSwqBK2uD2m69olERjKpYdOuPc',
                baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
                model: "gemini-2.5-flash"
            }
        });
        
        // 设置并发限制 - 同时最多3个请求（URL分析比文本分析更复杂）
        this.limit = pLimit(3);
    }

    async requestOpenaiApi(modelName, messages) {
        try {
            const prompt = messages[0].content;
            const result = await this.apiManager.callOpenAI(prompt, modelName);
            
            if (result.success) {
                return { gptOut: result.content, tokens: result.tokens.total };
            } else {
                console.error(`AI请求发生错误: ${result.error}`);
                return null;
            }
        } catch (error) {
            console.error(`AI请求发生错误: ${error}`);
            return null;
        }
    }

    async analyzeUrlDateFormat(url, newspaperName) {
        const prompt = `
你是一个专业的URL日期格式分析专家。请分析给定的报纸网站URL中的日期格式模式。

示例分析：
输入URL：http://jlrbszb.dajilin.com/pad/paper/layout/202508/29/node_01.html
输出：{
  "templateUrl": "http://jlrbszb.dajilin.com/pad/paper/layout/\${yyyymm}/\${dd}/node_01.html",
  "dateFormat": "\${yyyymm}/\${dd}",
  "datePattern": "202508/29",
  "confidence": "high",
  "explanation": "URL中包含202508/29格式，其中202508是年月(YYYYMM)，29是日(DD)"
}

输入URL：https://epaper.bjnews.com.cn/html/2025/20250829/20250829_A01/20250829_A01_6807.html
输出：{
  "templateUrl": "https://epaper.bjnews.com.cn/html/2025/\${yyyymmdd}/\${yyyymmdd}_A01/\${yyyymmdd}_A01_6807.html",
  "dateFormat": "\${yyyy}/\${yyyymmdd}",
  "datePattern": "2025/20250829",
  "confidence": "high",
  "explanation": "URL中包含2025/20250829格式，其中2025是年(YYYY)，20250829是完整日期(YYYYMMDD)"
}

输入URL：https://jxrb.jxwmw.cn/
输出：{
  "templateUrl": "https://jxrb.jxwmw.cn/",
  "dateFormat": "manual_check_required",
  "datePattern": "none",
  "confidence": "low",
  "explanation": "URL中未发现明显的日期格式模式，可能需要动态加载或特殊处理"
}

常见日期格式变量：
- \${yyyy}: 4位年份 (如2025)
- \${mm}: 2位月份 (如08)
- \${dd}: 2位日期 (如29)
- \${yyyymm}: 6位年月 (如202508)
- \${yyyymmdd}: 8位完整日期 (如20250829)
- \${yyyy}-\${mm}-\${dd}: 带横线分隔 (如2025-08-29)
- date=\${yyyy}-\${mm}-\${dd}: 查询参数格式

请分析以下报纸URL并返回JSON格式结果：

报纸名称：${newspaperName}
URL：${url}

输出JSON：`;

        const messages = [{ role: "user", content: prompt }];
        const result = await this.requestOpenaiApi("gemini-2.5-flash", messages);
        return result;
    }

    // 并发分析单个URL
    async analyzeSingleUrl(newspaper, index, total) {
        return this.limit(async () => {
            try {
                console.log(`[${index + 1}/${total}] 🔍 AI分析: ${newspaper.name}`);
                console.log(`  URL: ${newspaper.url}`);
                if (newspaper.templateUrl) {
                    return newspaper;
                }
                
                const result = await this.analyzeUrlDateFormat(newspaper.url, newspaper.name);
                
                if (result && result.gptOut) {
                    try {
                        // 尝试解析AI返回的JSON
                        const jsonMatch = result.gptOut.match(/\{[\s\S]*\}/);
                        if (jsonMatch) {
                            const aiAnalysis = JSON.parse(jsonMatch[0]);
                            
                            console.log(`  ✅ 格式: ${aiAnalysis.dateFormat}`);
                            console.log(`  📝 说明: ${aiAnalysis.explanation}`);
                            console.log(`  🎯 置信度: ${aiAnalysis.confidence}`);
                            
                            return {
                                ...newspaper,
                                templateUrl: aiAnalysis.templateUrl,
                                dateFormat: aiAnalysis.dateFormat,
                                datePattern: aiAnalysis.datePattern,
                                confidence: aiAnalysis.confidence,
                                explanation: aiAnalysis.explanation,
                                aiAnalyzed: true,
                                tokens: result.tokens
                            };
                        } else {
                            throw new Error('无法解析AI返回的JSON');
                        }
                    } catch (parseError) {
                        console.log(`  ⚠️ AI返回格式解析失败: ${parseError.message}`);
                        console.log(`  📄 原始回复: ${result.gptOut}`);
                        
                        // 回退到规则分析
                        return this.fallbackAnalysis(newspaper);
                    }
                } else {
                    console.log(`  ❌ AI调用失败，使用规则分析`);
                    return this.fallbackAnalysis(newspaper);
                }
            } catch (error) {
                console.error(`  💥 ${newspaper.name} 分析出错: ${error.message}`);
                return this.fallbackAnalysis(newspaper);
            }
        });
    }

    // 回退到规则分析（基于原始脚本的逻辑）
    fallbackAnalysis(newspaper) {
        const url = newspaper.url;
        
        // 规则模式匹配
        const patterns = [
            {
                regex: /\/(\d{4})\/(\d{8})\//g,
                format: (url, matches) => url.replace(matches[0], `/${matches[1]}/\${yyyymmdd}/`),
                description: '${yyyy}/${yyyymmdd}'
            },
            {
                regex: /\/(\d{8})\//g,
                format: (url, matches) => url.replace(matches[0], '/${yyyymmdd}/'),
                description: '${yyyymmdd}'
            },
            {
                regex: /\/(\d{6})\/(\d{2})\//g,
                format: (url, matches) => url.replace(matches[0], '/${yyyymm}/${dd}/'),
                description: '${yyyymm}/${dd}'
            },
            {
                regex: /\/(\d{4})-(\d{2})\/(\d{2})\//g,
                format: (url, matches) => url.replace(matches[0], '/${yyyy}-${mm}/${dd}/'),
                description: '${yyyy}-${mm}/${dd}'
            },
            {
                regex: /date=(\d{4}-\d{2}-\d{2})/g,
                format: (url, matches) => url.replace(matches[0], 'date=${yyyy}-${mm}-${dd}'),
                description: 'date=${yyyy}-${mm}-${dd}'
            }
        ];

        for (const pattern of patterns) {
            const matches = [...url.matchAll(pattern.regex)];
            if (matches.length > 0) {
                const templateUrl = pattern.format(url, matches[0]);
                return {
                    ...newspaper,
                    templateUrl: templateUrl,
                    dateFormat: pattern.description,
                    confidence: 'medium',
                    explanation: '通过规则匹配识别的日期格式',
                    aiAnalyzed: false
                };
            }
        }

        return {
            ...newspaper,
            templateUrl: url,
            dateFormat: 'manual_check_required',
            confidence: 'low',
            explanation: '未能识别日期格式，需要手动检查',
            aiAnalyzed: false
        };
    }

    async analyzeAllUrls() {
        const newspaperUrls = JSON.parse(fs.readFileSync('newspaper_urls.json', 'utf8'));
        
        console.log('🤖 启动AI增强URL格式分析器');
        console.log(`📊 待分析报纸数量: ${newspaperUrls.length}`);
        console.log(`🚀 并发数设置: 3个同时请求`);
        console.log('='.repeat(80));
        
        const startTime = Date.now();
        
        // 并发分析所有URL
        const analysisPromises = newspaperUrls.map((newspaper, index) => 
            this.analyzeSingleUrl(newspaper, index, newspaperUrls.length)
        );
        
        const results = await Promise.all(analysisPromises);
    
        // 更新原始文件
        fs.writeFileSync('newspaper_urls.json', JSON.stringify(results.map(r => ({
            name: r.name,
            url: r.url,
            templateUrl: r.templateUrl,
        })), null, 2));
        
        // 保存详细分析结果
        // fs.writeFileSync('newspaper_ai_analysis_detailed.json', JSON.stringify(outputData, null, 2));
        
        console.log('\n' + '='.repeat(80));
        console.log('🎉 AI增强分析完成！');
        // console.log(`💰 总Token消耗: ${totalTokens}`);
        
        return results;
    }
}

// 运行AI增强分析
const analyzer = new AIUrlFormatAnalyzer();
analyzer.analyzeAllUrls();

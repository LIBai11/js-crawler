/**
 * 新闻网站爬虫配置文件
 * 支持多个新闻网站的配置化爬取
 */

export const NEWSPAPER_CONFIGS = {
    "中国青年报": {
        urlTitle: 'https://zqb.cyol.com/pc/layout/%s%s/%s/node_01.html',
        urlLink: 'https://zqb.cyol.com/pc/layout/%s%s/%s/%s',
        urlContent: 'https://zqb.cyol.com/pc/content/%s%s/%s/%s',
        urlKeywords: 'content',
        dateFormat: "YYYYMMDD",
        dateSeparator: "",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        selectors: {
            pageListContainer: { class: 'ban-list' },
            pageListItems: 'li',
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: { class: 'news-list' },
            titleListFallback: null,
            titleListItems: 'li',
            contentTitle: ['h1'],
            contentBody: { id: 'ozoom' }
        }
    },

    "经济日报": {
        urlTitle: 'http://ipaper.ce.cn/pc/layout/%s%s/%s/node_01.html',
        urlLink: 'http://ipaper.ce.cn/pc/layout/%s%s/%s/%s',
        urlContent: 'http://ipaper.ce.cn/pc/content/%s%s/%s/%s',
        urlKeywords: 'content',
        dateFormat: "YYYYMMDD",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        dateSeparator: "",
        selectors: {
            pageListContainer: { class: 'page-num' },
            pageListItems: 'li',
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: { class: 'newsList' },
            titleListFallback: null,
            titleListItems: 'li',
            contentTitle: ['h3', 'h1', 'h2'],
            contentBody: { id: 'ozoom' }
        }
    },

    "中国妇女报": {
        urlTitle: 'https://paper.cnwomen.com.cn/html/%s-%s/%s/node_1.htm',
        urlLink: 'https://paper.cnwomen.com.cn/html/%s-%s/%s/%s',
        urlContent: 'https://paper.cnwomen.com.cn/html/%s-%s/%s/%s',
        urlKeywords: 'content_',
        dateFormat: "YYYY-MM-DD",
        dateSeparator: "-",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        selectors: {
            pageListContainer: null,
            pageListItems: 'a[href*="node_"]',
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: { class: 'list-unstyled' },
            titleListFallback: { class: 'list-unstyled' },
            titleListItems: 'li',
            contentTitle: ['h3', 'h1', 'h2'],
            contentBody: { class: 'article-content' }
        }
    },

    "中国教育报": {
        urlTitle: 'http://paper.jyb.cn/zgjyb/html/%s-%s/%s/node_1.htm',
        urlLink: 'http://paper.jyb.cn/zgjyb/html/%s-%s/%s/%s',
        urlContent: 'http://paper.jyb.cn/zgjyb/html/%s-%s/%s/%s',
        urlKeywords: 'content_',
        dateFormat: "YYYY-MM-DD",
        dateSeparator: "-",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        selectors: {
            pageListContainer: { class: 'right_title-name' },
            pageListItems: 'a',
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: null,
            titleListFallback: null,
            titleListItems: 'li',
            contentTitle: ['.title1'],
            contentBody: { class: 'oooot' }
        }
    },

    "解放军报": {
        urlTitle: 'http://www.81.cn/_szb/jfjb/%s/%s/%s/index.json',
        urlLink: 'http://www.81.cn/_szb/jfjb/%s/%s/%s/index.json',
        urlContent: 'http://www.81.cn/_szb/jfjb/%s/%s/%s/index.json',
        checkAvailability: true, // 标识需要检查当天是否有报纸
        urlKeywords: 'api_json',
        dateFormat: "YYYY-MM-DD",
        dateSeparator: "-",
        apiMode: true,
        selectors: {
            pageListContainer: null,
            pageListItems: null,
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: null,
            titleListFallback: null,
            titleListItems: null,
            contentTitle: null,
            contentBody: null
        }
    },

    "工人日报": {
        urlTitle: 'https://www.workercn.cn/papers/grrb/%s/%s/%s/1/page.html',
        urlLink: 'https://www.workercn.cn/papers/grrb/%s/%s/%s/%s/page.html',
        urlContent: 'https://www.workercn.cn%s', // 直接拼接相对路径，避免重复
        urlKeywords: 'news-',
        checkAvailability: true, // 标识需要检查当天是否有报纸
        dateFormat: "YYYY-MM-DD",
        dateSeparator: "-",
        selectors: {
            pageListContainer: null,
            pageListItems: 'a[href*="/page.html"]',
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: null,
            titleListFallback: null,
            titleListItems: 'a[href*="news-"]', // 查找包含news-的文章链接
            contentTitle: ['.ctitle'],
            contentBody: { class: 'content' }
        }
    },

    "新华每日电讯": {
        urlTitle: 'http://mrdx.cn/content/%s%s%s/Page01DK.htm',
        urlLink: 'http://mrdx.cn/content/%s%s%s/%s',
        urlContent: 'http://mrdx.cn/content/%s%s%s/%s',
        urlKeywords: 'Articel',
        dateFormat: "YYYYMMDD",
        dateSeparator: "",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        directArticleMode: true, // 标识直接从首页获取文章链接，不需要版面
        selectors: {
            pageListContainer: null,
            pageListItems: null,
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: null,
            titleListFallback: null,
            titleListItems: 'a[daoxiang]', // 直接查找带有daoxiang属性的链接
            contentTitle: ['h2', 'h3', 'h1'],
            contentBody: { class: 'neirong' }
        }
    },

    "文摘报": {
        urlTitle: 'https://epaper.gmw.cn/wzb/html/%s-%s/%s/nbs.D110000wzb_01.htm',
        urlLink: 'https://epaper.gmw.cn/wzb/html/%s-%s/%s/%s',
        urlContent: 'https://epaper.gmw.cn/wzb/html/%s-%s/%s/%s',
        urlKeywords: 'nw.D110000wzb',
        dateFormat: "YYYY-MM-DD",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        dateSeparator: "-",
        selectors: {
            pageListContainer: { id: 'pageList' },
            pageListItems: 'li',
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: null,
            titleListFallback: null,
            titleListItems: 'li',
            contentTitle: ['h1', 'h2', 'h3'],
            contentBody: { id: 'ozoom' }
        }
    },

    "中国消费者报": {
        urlTitle: 'https://zxb.ccn.com.cn/html/zxb/%s%s%s/vA0.html',
        urlLink: 'https://zxb.ccn.com.cn%s', // 直接拼接相对路径
        urlContent: 'https://zxb.ccn.com.cn%s', // 直接拼接相对路径
        urlKeywords: 'v',
        dateFormat: "YYYYMMDD",
        dateSeparator: "",
        sslProblematic: true,
        checkAvailability: true, // 标识需要检查当天是否有报纸
        selectors: {
            pageListContainer: null, // 直接查找版面链接
            pageListItems: 'a[href^="/html/zxb/"][href*="v"][href$=".html"]', // 查找版面链接
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: null, // 直接查找文章链接
            titleListFallback: null,
            titleListItems: 'a[href^="/html/zxb/"][href$=".html"]:not([href*="v"]):not([href*="index"])', // 查找文章链接（数字ID）
            contentTitle: { class: 'f-20' },
            contentBody: 'font'
        }
    },

    "中国文化报": {
        urlTitle: 'https://npaper.ccmapp.cn/zh-CN/?date=%s-%s-%s&page=1',
        urlLink: 'https://npaper.ccmapp.cn/zh-CN/?date=%s-%s-%s&page=%s',
        urlContent: 'https://npaper.ccmapp.cn/zh-CN/detail?%s',
        urlKeywords: 'detail',
        dateFormat: "YYYY-MM-DD",
        dateSeparator: "-",
        apiMode: true,
        checkAvailability: true, // 标识需要检查当天是否有报纸
        customApiMode: true, // 标识使用自定义API模式
        apiConfig: {
            url: 'https://zcy.ccmapp.cn/apis/resource/digitalboardnew/get',
            token: '5ea1ae83de3c22d2703a5b08',
            method: 'GET'
        },
        selectors: {
            pageListContainer: null,
            pageListItems: null,
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: null,
            titleListFallback: null,
            titleListItems: null,
            contentTitle: null,
            contentBody: null
        }
    },

    "中国社会报": {
        urlTitle: 'https://epaper.shehuiwang.cn/epaper/zgshb/%s/%s/%s/pub_index.html',
        urlLink: 'https://epaper.shehuiwang.cn/epaper/zgshb/%s/%s/%s/%s',
        urlContent: 'https://epaper.shehuiwang.cn/epaper/zgshb/%s/%s/%s/%s',
        urlKeywords: 'story',
        dateFormat: "YYYY-MM-DD",
        dateSeparator: "-",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        selectors: {
            pageListContainer: { class: 'listTitle' },
            pageListItems: 'a',
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: null,
            titleListFallback: null,
            titleListItems: 'a[href*="story/"]',
            contentTitle: { class: 'articleTitle' },
            contentBody: { class: 'articleContent' }
        }
    },

    // "检察日报": {
    //     urlTitle: 'https://newspaper.jcrb.com/%s/%s%s%s/%s%s%s_plist.htm',
    //     urlLink: 'https://newspaper.jcrb.com/%s/%s%s%s/%s',
    //     urlContent: 'https://newspaper.jcrb.com/%s/%s%s%s/%s',
    //     urlKeywords: '.html',
    //     dateFormat: "YYYYMMDD",
    //     dateSeparator: "",
    //     checkAvailability: false, // 标识需要检查当天是否有报纸
    //     encoding: "gbk", // 指定编码为GBK
    //     selectors: {
    //         pageListContainer: null,
    //         pageListItems: 'a[href$=".html"]',
    //         pageListFallback: null,
    //         pageListFallbackItems: null,
    //         titleListContainer: null,
    //         titleListFallback: null,
    //         titleListItems: '.STYLE9.STYLE9',
    //         contentTitle: null,
    //         contentBody: 'body > table > tbody > tr:nth-child(1) > td:nth-child(2) > table:nth-child(2) > tbody > tr > td > table > tbody > tr:nth-child(2) > td > div > table'
    //     }
    // },

    "中国经济导报": {
        urlTitle: 'https://www.ceh.com.cn/epaper/uniflows/html/%s/%s/%s/boardurl.htm',
        urlLink: 'https://www.ceh.com.cn/epaper/uniflows/html/%s/%s/%s/%s',
        urlContent: 'https://www.ceh.com.cn/epaper/uniflows/html/%s/%s/%s/%s/%s',
        urlKeywords: '.htm',
        dateFormat: "YYYY-MM-DD",
        dateSeparator: "-",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        encoding: "gbk", // 指定编码为GBK
        selectors: {
            pageListContainer: null,
            pageListItems: 'a[href*=".htm"]',
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: null,
            titleListFallback: null,
            titleListItems: '.title_in',
            contentTitle: ['h1', 'h2', 'h3'],
            contentBody: { class: 'content_sro' }
        }
    },

    "中华读书报": {
        urlTitle: 'https://epaper.gmw.cn/zhdsb/html/%s-%s/%s/nbs.D110000zhdsb_01.htm',
        urlLink: 'https://epaper.gmw.cn/zhdsb/html/%s-%s/%s/%s',
        urlContent: 'https://epaper.gmw.cn/zhdsb/html/%s-%s/%s/%s',
        urlKeywords: 'nw.D110000zhdsb',
        dateFormat: "YYYY-MM-DD",
        dateSeparator: "-",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        selectors: {
            pageListContainer: { id: 'pageList' },
            pageListItems: 'a',
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: { id: 'titleList' },
            titleListFallback: null,
            titleListItems: 'a',
            contentTitle: ['h1', 'h2', 'h3'],
            contentBody: { id: 'ozoom' }
        }
    },

    "经济观察报": {
        apiMode: true, // 标识为API模式
        apiConfig: {
            baseUrl: 'https://api.eeo.com.cn/',
            params: {
                app: 'epaper',
                controller: 'special',
                action: 'getEpaper',
                key: '9e89202f0cff20029199b19e7882c1fa',
                sign: 'eeo'
            },
            startQid: 1204, // 2025-01-04是第一期，qid=1204
            startDate: '2025-01-04' // 对应的开始日期
        },
        dateFormat: "YYYY-MM-DD",
        dateSeparator: "-",
        selectors: {
            // API模式不需要传统选择器
            pageListContainer: null,
            pageListItems: null,
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: null,
            titleListFallback: null,
            titleListItems: null,
            contentTitle: null,
            contentBody: null
        }
    },

    "深圳特区数字报": {
        urlTitle: null, // 没有版面列表页
        urlLink: 'https://sztqb.sznews.com/PC/layout/%s%s/%s/node_%s.html',
        urlContent: 'https://sztqb.sznews.com/PC/layout/%s%s/%s/node_%s.html?link=%s',
        urlKeywords: 'content_',
        dateFormat: "YYYY-MM-DD",
        dateSeparator: "-",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        selectors: {
            pageListContainer: null, // 没有版面列表页
            pageListItems: null,
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: { class: 'newslist' },
            titleListFallback: null,
            titleListItems: 'a',
            contentTitle: ['h3'],
            contentBody: { class: 'newsdetatext' }
        }
    },

    "中国组织人事报": {
        apiMode: true, // 标识为API模式
        customApiMode: true, // 标识使用自定义API模式
        apiConfig: {
            // 获取日期ID列表的API
            dateListUrl: 'https://www.zuzhirenshi.com/api/welcome/selectPastDianZiBao',
            // 获取版面和文章信息的API
            pageListUrl: 'https://www.zuzhirenshi.com/api/welcome/dianZiBaoHomePage',
            // 获取文章内容的API
            articleUrl: 'https://www.zuzhirenshi.com/api/welcome/selectNews',
            headers: {
                'Accept': 'application/json, text/javascript, */*; q=0.01',
                'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8,en-GB;q=0.7,en-US;q=0.6',
                'Connection': 'keep-alive',
                'Content-Type': 'application/json;charset=UTF-8',
                'DNT': '1',
                'Origin': 'https://www.zuzhirenshi.com',
                'Referer': 'https://www.zuzhirenshi.com/newspaper/index',
                'Sec-Fetch-Dest': 'empty',
                'Sec-Fetch-Mode': 'cors',
                'Sec-Fetch-Site': 'same-origin',
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36 Edg/139.0.0.0',
                'X-Requested-With': 'XMLHttpRequest',
                'sec-ch-ua': '"Not;A=Brand";v="99", "Microsoft Edge";v="139", "Chromium";v="139"',
                'sec-ch-ua-mobile': '?0',
                'sec-ch-ua-platform': '"macOS"'
            }
        },
        dateFormat: "YYYY-MM-DD",
        dateSeparator: "-",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        selectors: {
            // API模式不需要传统选择器
            pageListContainer: null,
            pageListItems: null,
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: null,
            titleListFallback: null,
            titleListItems: null,
            contentTitle: null,
            contentBody: null
        }
    },

    "解放日报": {
        apiMode: true, // 标识为API模式
        customApiMode: true, // 标识使用自定义API模式
        apiConfig: {
            // 获取版面和文章信息的API
            naviUrl: 'https://www.shobserver.com/staticsg/data/journal/jfrb/{date}/navi.json',
            // 获取文章内容的API
            articleUrl: 'https://www.shobserver.com/staticsg/data/journal/jfrb/{date}/{page}/article/{id}.json',
            headers: {
                'Accept': '*/*',
                'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8,en-GB;q=0.7,en-US;q=0.6',
                'Connection': 'keep-alive',
                'DNT': '1',
                'Referer': 'https://www.shobserver.com/staticsg/res/html/journal/index.html',
                'Sec-Fetch-Dest': 'empty',
                'Sec-Fetch-Mode': 'cors',
                'Sec-Fetch-Site': 'same-origin',
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36 Edg/139.0.0.0',
                'sec-ch-ua': '"Not;A=Brand";v="99", "Microsoft Edge";v="139", "Chromium";v="139"',
                'sec-ch-ua-mobile': '?0',
                'sec-ch-ua-platform': '"macOS"'
            }
        },
        dateFormat: "YYYY-MM-DD",
        dateSeparator: "-",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        selectors: {
            // API模式不需要传统选择器
            pageListContainer: null,
            pageListItems: null,
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: null,
            titleListFallback: null,
            titleListItems: null,
            contentTitle: null,
            contentBody: null
        }
    },

    "中国财经报": {
        apiMode: true, // 标识为API模式
        customApiMode: true, // 标识使用自定义API模式
        apiConfig: {
            // 获取版面列表的API
            menuUrl: 'http://114.118.9.73/reader/layout/findBmMenu.do',
            // 获取文章列表的API
            detailUrl: 'http://114.118.9.73/reader/layout/getBmDetail.do',
            // 获取文章内容的API
            articleUrl: 'http://114.118.9.73/reader/layout/detailData.do',
            headers: {
                'Accept': 'application/json, text/javascript, */*; q=0.01',
                'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8,en-GB;q=0.7,en-US;q=0.6',
                'Connection': 'keep-alive',
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'DNT': '1',
                'Origin': 'http://114.118.9.73',
                'Referer': 'http://114.118.9.73/epaper/',
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36 Edg/139.0.0.0',
                'X-Requested-With': 'XMLHttpRequest'
            }
        },
        dateFormat: "YYYYMMDD",
        dateSeparator: "",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        selectors: {
            // API模式不需要传统选择器
            pageListContainer: null,
            pageListItems: null,
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: null,
            titleListFallback: null,
            titleListItems: null,
            contentTitle: null,
            contentBody: null
        }
    },

    "中国改革报": {
        urlTitle: 'http://www.cfgw.net.cn/epaper/%s%s/%s/node_01.htm',
        urlLink: 'http://www.cfgw.net.cn/epaper/%s%s/%s/%s',
        urlContent: 'http://www.cfgw.net.cn/epaper/content/%s%s/%s/%s',
        urlKeywords: 'content_',
        dateFormat: "YYYY-MM-DD",
        dateSeparator: "-",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        selectors: {
            pageListContainer: { id: 'layoutlist' },
            pageListItems: 'a',
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: { id: 'articlelist' },
            titleListFallback: null,
            titleListItems: 'a',
            contentTitle: ['h1', 'h2', 'h3'],
            contentBody: { class: 'detail-art' }
        }
    },

    "人民政协报": {
        apiMode: true, // 标识为API模式
        customApiMode: true, // 标识使用自定义API模式
        apiConfig: {
            baseUrl: 'https://ipvv.183read.cc/zxh_api/v1/',
            // 认证参数
            appKey: '337439fef71af08fe85942ebd690e43f',
            signKey: '6e722fa9b9babebb4657e694e28b507e',
            imei: 'd97a317a294572d204f43879868ec2e8',
            // API端点
            apis: {
                // 按月份查询每天的item_id
                monthlyItems: 'newspaper.get.release.by.time',
                // 获取页面列表和文章列表
                pageData: 'newspaper.get.pc.data',
                // 获取文章内容
                articleInfo: 'newspaper.article.info.get'
            },
            headers: {
                'Accept': 'application/json, text/plain, */*',
                'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8,en-GB;q=0.7,en-US;q=0.6',
                'Connection': 'keep-alive',
                'DNT': '1',
                'Origin': 'https://rmzxb.183read.cc',
                'Referer': 'https://rmzxb.183read.cc/',
                'Sec-Fetch-Dest': 'empty',
                'Sec-Fetch-Mode': 'cors',
                'Sec-Fetch-Site': 'same-site',
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36 Edg/139.0.0.0',
                'sec-ch-ua': '"Not;A=Brand";v="99", "Microsoft Edge";v="139", "Chromium";v="139"',
                'sec-ch-ua-mobile': '?0',
                'sec-ch-ua-platform': '"macOS"'
            }
        },
        dateFormat: "YYYY-MM-DD",
        dateSeparator: "-",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        selectors: {
            // API模式不需要传统选择器
            pageListContainer: null,
            pageListItems: null,
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: null,
            titleListFallback: null,
            titleListItems: null,
            contentTitle: null,
            contentBody: null
        }
    },
    "南方日报": {
        urlTitle: 'https://epaper.nfnews.com/nfdaily/html/%s%s/%s/node_A01.html',
        urlLink: 'https://epaper.nfnews.com/nfdaily/html/%s%s/%s/%s',
        urlContent: 'https://epaper.nfnews.com/nfdaily/html/%s%s/%s/%s',
        urlKeywords: 'content_',
        dateFormat: "YYYYMMDD",
        dateSeparator: "",
        checkAvailability: true, // 标识需要检查当天是否有报纸
        mixedLayout: true,
        selectors: {
            pageListContainer: null,
            pageListItems: 'h3',
            pageListFallback: null,
            pageListFallbackItems: null,
            titleListContainer: null,
            titleListFallback: null,
            titleListItems: 'li',
            contentTitle: ['h1', 'h2', 'h3'],
            contentBody: { id: 'content' }
        }
    },

    // "中国纪检监察报": {
    //     apiMode: true, // 标识为API模式
    //     // 注意：该网站有强反爬虫机制，需要验证码验证，当前配置可能无法直接使用
    //     // 需要先在浏览器中访问 https://jjjcb.ccdi.gov.cn/epaper/ 完成验证码验证
    //     // 然后复制有效的Cookie到配置中才能正常使用
    //     apiConfig: {
    //         baseUrl: 'https://jjjcb.ccdi.gov.cn/reader/layout/',
    //         menuApi: 'findBmMenu.do', // 获取版面菜单的API
    //         detailApi: 'detailData.do', // 获取文章详情的API
    //         headers: {
    //             'Accept': 'application/json, text/javascript, */*; q=0.01',
    //             'Accept-Encoding': 'gzip, deflate, br, zstd',
    //             'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8,en-GB;q=0.7,en-US;q=0.6',
    //             'Connection': 'keep-alive',
    //             'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    //             'Cookie': '_trs_uv=meb3qhf9_4878_gt1g; _trs_ua_s_1=medlbbjm_4878_dhvv; HMF_CI=5b16c4376c28a656c5991ab39f566a52159dfae8561128989a98a39738dc0b336df7847d429c41f1265c19f3bb500b95649dcd9a0978af3b2db1ca3e10db024868; HMY_JC=66076c7e5aaa2520c5ebc3d364fac433ba8079324a00ca821c695d864dd958d928,; HBB_HC=153e8844bfeeaf41ff6c8dbcae5652518c1c73262b5b4031bafa8c46098c3043366c925d6f18722f729e3351e7701c855e',
    //             'DNT': '1',
    //             'Host': 'jjjcb.ccdi.gov.cn',
    //             'Origin': 'https://jjjcb.ccdi.gov.cn',
    //             'Referer': 'https://jjjcb.ccdi.gov.cn/epaper/',
    //             'Sec-Fetch-Dest': 'empty',
    //             'Sec-Fetch-Mode': 'cors',
    //             'Sec-Fetch-Site': 'same-origin',
    //             'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36 Edg/139.0.0.0',
    //             'X-Requested-With': 'XMLHttpRequest',
    //             'sec-ch-ua': '"Not;A=Brand";v="99", "Microsoft Edge";v="139", "Chromium";v="139"',
    //             'sec-ch-ua-mobile': '?0',
    //             'sec-ch-ua-platform': '"macOS"'
    //         }
    //     },
    //     dateFormat: "YYYYMMDD",
    //     dateSeparator: "",
    //     checkAvailability: true, // 标识需要检查当天是否有报纸
    //     selectors: {
    //         // API模式不需要传统选择器
    //         pageListContainer: null,
    //         pageListItems: null,
    //         pageListFallback: null,
    //         pageListFallbackItems: null,
    //         titleListContainer: null,
    //         titleListFallback: null,
    //         titleListItems: null,
    //         contentTitle: null,
    //         contentBody: null
    //     }
    // },

    // "科技日报": {
    //     apiMode: true, // 标识为API模式
    //     apiConfig: {
    //         // 获取版面列表的API
    //         editionsUrl: 'https://epaper.stdaily.com/stdailynewspaperapi/uv/article/period/periodTime',
    //         // 获取文章列表的API
    //         articlesUrl: 'https://epaper.stdaily.com/stdailynewspaperapi/uv/article/article/editionId',
    //         // 固定参数
    //         siteId: '811c18b08cf04e79be3b67d6902ee1a7',
    //         code: 'KJRB',
    //         headers: {
    //             'Accept': 'application/json, text/plain, */*',
    //             'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8,en-GB;q=0.7,en-US;q=0.6',
    //             'Connection': 'keep-alive',
    //             'Content-Type': 'application/json',
    //             'DNT': '1',
    //             'Origin': 'https://epaper.stdaily.com',
    //             'Referer': 'https://epaper.stdaily.com/statics/technology-site/index.html',
    //             'Sec-Fetch-Dest': 'empty',
    //             'Sec-Fetch-Mode': 'cors',
    //             'Sec-Fetch-Site': 'same-origin',
    //             'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36 Edg/139.0.0.0',
    //             'sec-ch-ua': '"Not;A=Brand";v="99", "Microsoft Edge";v="139", "Chromium";v="139"',
    //             'sec-ch-ua-mobile': '?0',
    //             'sec-ch-ua-platform': '"macOS"',
    //             'x-requested-with': 'XMLHttpRequest'
    //         }
    //     },
    //     dateFormat: "YYYY-MM-DD",
    //     dateSeparator: "-",
    //     checkAvailability: true, // 标识需要检查当天是否有报纸
    //     selectors: {
    //         // API模式不需要传统选择器
    //         pageListContainer: null,
    //         pageListItems: null,
    //         pageListFallback: null,
    //         pageListFallbackItems: null,
    //         titleListContainer: null,
    //         titleListFallback: null,
    //         titleListItems: null,
    //         contentTitle: null,
    //         contentBody: null
    //     }
    // }
};

export const DEFAULT_CONFIG = {
    sleepTime: 0.2,
    timeout: 10000,
    retryTimes: 3,
    startDate: "20250101",
    proxy: {
        enabled: true,
        http: "http://127.0.0.1:1080",
        https: null,
        auth: null
    },
    headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8,en-GB;q=0.7,en-US;q=0.6',
        'Accept-Encoding': 'gzip, deflate, br',
        'Connection': 'keep-alive',
        'Cache-Control': 'max-age=0',
        'Upgrade-Insecure-Requests': '1',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
        'Sec-Fetch-User': '?1',
        'DNT': '1',
        'Pragma': 'no-cache'
    },
    userAgentPool: [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36',
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0'
    ]
};

export function getAvailableNewspapers() {
    return Object.keys(NEWSPAPER_CONFIGS);
}

export function getNewspaperConfig(newspaperName) {
    return NEWSPAPER_CONFIGS[newspaperName];
}

export function formatDateForNewspaper(year, month, day, newspaperName) {
    const config = getNewspaperConfig(newspaperName);
    if (!config) {
        return [year, month, day];
    }

    if (config.dateFormat === "YYYY-MM-DD") {
        return [year, month, day];
    } else {
        return [year, month, day];
    }
}
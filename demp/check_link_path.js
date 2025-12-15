import fs from 'fs';
import path from 'path';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { fileURLToPath } from 'url';
import iconv from 'iconv-lite';
import https from 'https';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 创建忽略SSL证书验证的axios实例
const axiosInstance = axios.create({
  httpsAgent: new https.Agent({
    rejectUnauthorized: false,
    keepAlive: true,
    timeout: 30000
  }),
  timeout: 30000, // 30秒超时
  maxRedirects: 5, // 最大重定向次数
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    'Accept-Encoding': 'gzip, deflate',
    'Connection': 'keep-alive',
    'Upgrade-Insecure-Requests': '1'
  }
});

const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'newspaper_title_content_paths.json'), 'utf8')).filter(item => item.enable !== false);

// 重试函数
async function retryRequest(url, maxRetries = 3) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const res = await axiosInstance.get(url, {
        responseType: 'arraybuffer',
      });
      return res;
    } catch (error) {
      console.log(`第 ${i + 1} 次尝试失败: ${url}, 错误: ${error.message}`);
      
      if (i === maxRetries - 1) {
        throw error; // 最后一次重试失败，抛出错误
      }
      
      // 等待一段时间后重试
      await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
    }
  }
}

const main = async () => {
  const result = [];
  let successCount = 0;
  let failCount = 0;
  
  console.log(`开始检查 ${data.length} 个网站的链接路径...`);
  
  for (let i = 0; i < data.length; i++) {
    const item = data[i];
    console.log(`[${i + 1}/${data.length}] 检查: ${item.name}`);
    
    let res;
    try {
      res = await retryRequest(item.url);
      successCount++;
    } catch (error) {
      console.error(`❌ 请求失败: ${item.url}, 错误: ${error.message}`);
      failCount++;
      continue;
    }
    const html = iconv.decode(res.data, item.encoding || 'utf8');
    const $ = cheerio.load(html);
    const linkPath = item.linkPath;
    const linkPathElements = $(linkPath);
    // 判断是不是 a 标签，如果不是，获取里面的所有 a 标签
    let $as = [];
    for (const linkPathElement of linkPathElements) {
      const $element = $(linkPathElement);
      if ($element.prop('tagName') === 'A') {
        $as.push($element);
      } else {
        const aElements = $element.find('a');
        for (const aElement of aElements) {
          $as.push($(aElement));
        }
      }
    }
    $as = $as.filter(v => v.attr('href') && v.text().trim());
    result.push({
      name: item.name,
      url: item.url,
      linkPath: item.linkPath,
      linkPathElements: $as.map(v => v.text())
    });
    
    // 添加延迟避免请求过于频繁
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  
  console.log(`\n📊 检查完成!`);
  console.log(`✅ 成功: ${successCount} 个网站`);
  console.log(`❌ 失败: ${failCount} 个网站`);
  console.log(`📝 总计: ${data.length} 个网站`);
  
  fs.writeFileSync(path.join(__dirname, 'link_path_check_result.json'), JSON.stringify(result, null, 2));
  console.log(`💾 结果已保存到: link_path_check_result.json`);
};

main();
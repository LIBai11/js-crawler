// 将符合 0905 日期的 JSON 文件复制到 ./0905 文件夹下
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const articlesDir = './demp/articles/';
const targetDate = '2025-09-05';
const outputDir = './0905';

// 使用 find 命令快速定位目标日期目录
function findDateDirectories(dirPath, targetDate) {
    try {
        const command = `find "${dirPath}" -type d -name "${targetDate}"`;
        const result = execSync(command, { encoding: 'utf8' });
        return result.trim().split('\n').filter(dir => dir.length > 0);
    } catch (error) {
        console.error('查找目录失败:', error.message);
        return [];
    }
}

// 创建输出目录结构
function createOutputDirectory(outputDir) {
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
        console.log(`创建输出目录: ${outputDir}`);
    }
}

// 复制文件并按 source 分类
function copyFilesBySource(sourceDir, targetDir, articlesDir) {
    let totalCopied = 0;
    const sourceStats = {};
    
    try {
        const jsonFiles = fs.readdirSync(sourceDir).filter(file => file.endsWith('.json'));
        console.log(`处理目录: ${sourceDir} (${jsonFiles.length} 个文件)`);
        
        for (const jsonFile of jsonFiles) {
            const sourcePath = path.join(sourceDir, jsonFile);
            
            try {
                // 读取 JSON 文件获取 source 信息
                const content = fs.readFileSync(sourcePath, 'utf8');
                const article = JSON.parse(content);
                
                if (article.source && article.date === "2025-09-05") {
                    const source = article.source;
                    
                    // 创建 source 子目录
                    const sourceDir = path.join(targetDir, source);
                    if (!fs.existsSync(sourceDir)) {
                        fs.mkdirSync(sourceDir, { recursive: true });
                    }
                    
                    // 复制文件
                    const targetPath = path.join(sourceDir, jsonFile);
                    fs.copyFileSync(sourcePath, targetPath);
                    
                    // 统计
                    if (!sourceStats[source]) {
                        sourceStats[source] = 0;
                    }
                    sourceStats[source]++;
                    totalCopied++;
                }
            } catch (error) {
                console.warn(`处理文件失败: ${sourcePath}`, error.message);
            }
        }
    } catch (error) {
        console.warn(`读取目录失败: ${sourceDir}`, error.message);
    }
    
    return { totalCopied, sourceStats };
}

// 主函数
function main() {
    console.log(`开始复制 ${targetDate} 的文章文件到 ${outputDir}...`);
    
    // 创建输出目录
    createOutputDirectory(outputDir);
    
    // 使用 find 命令快速定位所有目标日期目录
    const dateDirectories = findDateDirectories(articlesDir, targetDate);
    console.log(`找到 ${dateDirectories.length} 个目标日期目录, ${dateDirectories}`);
    
    // 复制文件
    let totalFilesCopied = 0;
    const allSourceStats = {};
    
    for (const dirPath of dateDirectories) {
        const { totalCopied, sourceStats } = copyFilesBySource(dirPath, outputDir, articlesDir);
        totalFilesCopied += totalCopied;
        
        // 合并统计信息
        for (const [source, count] of Object.entries(sourceStats)) {
            if (!allSourceStats[source]) {
                allSourceStats[source] = 0;
            }
            allSourceStats[source] += count;
        }
    }
    
    console.log(`\n复制完成!`);
    console.log(`总共复制了 ${totalFilesCopied} 个文件`);
    console.log(`涉及 ${Object.keys(allSourceStats).length} 个来源`);
    
    console.log(`\n各来源文件数量:`);
    const sortedSources = Object.entries(allSourceStats)
        .sort(([,a], [,b]) => b - a);
    
    for (const [source, count] of sortedSources) {
        console.log(`  ${source}: ${count} 个文件`);
    }
    
    console.log(`\n文件已按来源分类保存到: ${outputDir}/`);
}

// 运行主函数
main();

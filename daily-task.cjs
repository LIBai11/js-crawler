#!/usr/bin/env node

const { spawn, exec } = require('child_process');
const fs = require('fs').promises;
const path = require('path');

class DailyTaskRunner {
    constructor() {
        this.projectDir = __dirname;
        this.dempDir = path.join(this.projectDir, 'demp');
        this.logDir = path.join(this.dempDir, 'logs');
        this.today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
        this.logFile = path.join(this.logDir, `daily-task-${this.today}.log`);
        this.statsFile = path.join(this.logDir, `stats-${this.today}.json`);
        // 使用当前进程的 Node 绝对路径，避免 "node: command not found"
        this.nodeBin = process.execPath;
    }

    async ensureLogDir() {
        try {
            await fs.access(this.logDir);
        } catch {
            await fs.mkdir(this.logDir, { recursive: true });
        }
    }

    async log(message) {
        const timestamp = new Date().toISOString();
        const logMessage = `[${timestamp}] ${message}\n`;
        console.log(logMessage.trim());
        
        try {
            await fs.appendFile(this.logFile, logMessage);
        } catch (error) {
            console.error('写入日志失败:', error);
        }
    }

    async countJsonFiles(directory) {
        try {
            const files = await fs.readdir(directory);
            const jsonFiles = files.filter(file => file.endsWith('.json'));
            
            const fileStats = [];
            for (const file of jsonFiles) {
                const filePath = path.join(directory, file);
                const stats = await fs.stat(filePath);
                const fileDate = stats.mtime.toISOString().split('T')[0];
                
                fileStats.push({
                    name: file,
                    path: filePath,
                    modifiedDate: fileDate,
                    isToday: fileDate === this.today
                });
            }
            
            return fileStats;
        } catch (error) {
            await this.log(`统计JSON文件时出错: ${error.message}`);
            return [];
        }
    }

    async runCommand(command, cwd = this.projectDir) {
        return new Promise((resolve, reject) => {
            const process = spawn('sh', ['-c', command], { 
                cwd, 
                stdio: ['pipe', 'pipe', 'pipe'] 
            });
            
            let stdout = '';
            let stderr = '';
            
            process.stdout.on('data', (data) => {
                stdout += data.toString();
            });
            
            process.stderr.on('data', (data) => {
                stderr += data.toString();
            });
            
            process.on('close', (code) => {
                if (code === 0) {
                    resolve({ stdout, stderr });
                } else {
                    reject(new Error(`命令执行失败，退出码: ${code}\nstderr: ${stderr}`));
                }
            });
        });
    }

    async getInitialFileCount() {
        await this.log('获取执行前的JSON文件统计...');
        
        // 统计项目根目录的JSON文件
        const rootJsonFiles = await this.countJsonFiles(this.projectDir);
        const dempJsonFiles = await this.countJsonFiles(this.dempDir);
        
        return {
            root: rootJsonFiles,
            demp: dempJsonFiles,
            timestamp: new Date().toISOString()
        };
    }

    async getFinalFileCount() {
        await this.log('获取执行后的JSON文件统计...');
        
        const rootJsonFiles = await this.countJsonFiles(this.projectDir);
        const dempJsonFiles = await this.countJsonFiles(this.dempDir);
        
        return {
            root: rootJsonFiles,
            demp: dempJsonFiles,
            timestamp: new Date().toISOString()
        };
    }

    async calculateNewFiles(initialCount, finalCount) {
        const stats = {
            root: {
                initial: initialCount.root.length,
                final: finalCount.root.length,
                new: finalCount.root.length - initialCount.root.length,
                todayFiles: finalCount.root.filter(f => f.isToday).length
            },
            demp: {
                initial: initialCount.demp.length,
                final: finalCount.demp.length,
                new: finalCount.demp.length - initialCount.demp.length,
                todayFiles: finalCount.demp.filter(f => f.isToday).length
            },
            total: {
                newFiles: (finalCount.root.length - initialCount.root.length) + 
                         (finalCount.demp.length - initialCount.demp.length),
                todayFiles: finalCount.root.filter(f => f.isToday).length + 
                           finalCount.demp.filter(f => f.isToday).length
            }
        };

        return stats;
    }

    async saveStats(stats) {
        try {
            await fs.writeFile(this.statsFile, JSON.stringify(stats, null, 2));
            await this.log(`统计数据已保存到: ${this.statsFile}`);
        } catch (error) {
            await this.log(`保存统计数据失败: ${error.message}`);
        }
    }

    async run() {
        try {
            await this.ensureLogDir();
            await this.log('=== 开始执行每日定时任务 ===');
            
            // 获取初始文件统计
            const initialCount = await this.getInitialFileCount();
            
            // 执行第一个命令: node index.js
            await this.log(`执行命令: ${this.nodeBin} index.js`);
            try {
                const result1 = await this.runCommand(`${this.nodeBin} index.js`);
                await this.log('index.js 执行成功');
                if (result1.stdout) {
                    await this.log(`stdout: ${result1.stdout}`);
                }
            } catch (error) {
                await this.log(`index.js 执行失败: ${error.message}`);
            }
            
            // 执行第二个命令: cd ./demp && node crawler.js
            await this.log(`执行命令: cd ./demp && ${this.nodeBin} crawler.js`);
            try {
                const result2 = await this.runCommand(`${this.nodeBin} crawler.js`, this.dempDir);
                await this.log('crawler.js 执行成功');
                if (result2.stdout) {
                    await this.log(`stdout: ${result2.stdout}`);
                }
            } catch (error) {
                await this.log(`crawler.js 执行失败: ${error.message}`);
            }
            
            // 等待一下，确保文件写入完成
            await new Promise(resolve => setTimeout(resolve, 2000));
            
            // 获取最终文件统计
            const finalCount = await this.getFinalFileCount();
            
            // 计算新增文件
            const stats = await this.calculateNewFiles(initialCount, finalCount);
            
            // 记录统计结果
            await this.log('=== 文件统计结果 ===');
            await this.log(`根目录新增JSON文件: ${stats.root.new} 个`);
            await this.log(`demp目录新增JSON文件: ${stats.demp.new} 个`);
            await this.log(`总共新增JSON文件: ${stats.total.newFiles} 个`);
            await this.log(`今天修改的JSON文件总数: ${stats.total.todayFiles} 个`);
            
            // 保存详细统计
            const detailedStats = {
                date: this.today,
                execution: {
                    startTime: initialCount.timestamp,
                    endTime: finalCount.timestamp
                },
                files: stats,
                initialFiles: initialCount,
                finalFiles: finalCount
            };
            
            await this.saveStats(detailedStats);
            await this.log('=== 每日定时任务执行完成 ===');
            
        } catch (error) {
            await this.log(`执行过程中发生错误: ${error.message}`);
            process.exit(1);
        }
    }
}

// 如果直接运行此脚本
if (require.main === module) {
    const runner = new DailyTaskRunner();
    runner.run().then(() => {
        process.exit(0);
    }).catch((error) => {
        console.error('任务执行失败:', error);
        process.exit(1);
    });
}

module.exports = DailyTaskRunner;
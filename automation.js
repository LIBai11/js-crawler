#!/usr/bin/env node

/**
 * 爬虫自动化主入口
 * 统一管理所有爬虫的自动化执行和调度
 */

import { fileURLToPath } from 'url';
import { dirname } from 'path';
import path from 'path';
import fs from 'fs/promises';
import { spawn } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

class AutomationManager {
  constructor() {
    this.processes = new Map();
  }

  log(message, prefix = 'AUTO') {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] [${prefix}] ${message}`);
  }

  async checkFileExists(filePath) {
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  async runCommand(command, args = [], options = {}) {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, {
        stdio: 'inherit',
        cwd: options.cwd || __dirname,
        ...options
      });

      child.on('close', (code) => {
        if (code === 0) {
          resolve(code);
        } else {
          reject(new Error(`Command failed with exit code ${code}`));
        }
      });

      child.on('error', reject);
    });
  }

  async startUnifiedScheduler() {
    const schedulerPath = path.join(__dirname, 'unified-scheduler.js');
    
    if (!(await this.checkFileExists(schedulerPath))) {
      throw new Error('unified-scheduler.js not found');
    }

    this.log('🚀 启动统一调度器...');
    try {
      await this.runCommand('node', [schedulerPath]);
    } catch (error) {
      this.log(`❌ 统一调度器启动失败: ${error.message}`);
      throw error;
    }
  }

  async manualRunAll() {
    const schedulerPath = path.join(__dirname, 'unified-scheduler.js');
    
    if (!(await this.checkFileExists(schedulerPath))) {
      throw new Error('unified-scheduler.js not found');
    }

    this.log('🔧 手动执行所有爬虫...');
    try {
      await this.runCommand('node', [schedulerPath, '--manual']);
    } catch (error) {
      this.log(`❌ 手动执行失败: ${error.message}`);
      throw error;
    }
  }

  async runMainCrawler(args = []) {
    const mainPath = path.join(__dirname, 'index.js');
    
    if (!(await this.checkFileExists(mainPath))) {
      throw new Error('index.js not found');
    }

    this.log('📰 启动主爬虫...');
    try {
      await this.runCommand('node', [mainPath, ...args]);
    } catch (error) {
      this.log(`❌ 主爬虫执行失败: ${error.message}`);
      throw error;
    }
  }

  async runDempCrawler(args = ['--manual']) {
    const dempPath = path.join(__dirname, 'demp', 'main.js');
    
    if (!(await this.checkFileExists(dempPath))) {
      throw new Error('demp/main.js not found');
    }

    this.log('🤖 启动Demp爬虫...');
    try {
      await this.runCommand('node', [dempPath, ...args]);
    } catch (error) {
      this.log(`❌ Demp爬虫执行失败: ${error.message}`);
      throw error;
    }
  }

  async showStatus() {
    const schedulerPath = path.join(__dirname, 'unified-scheduler.js');
    
    if (!(await this.checkFileExists(schedulerPath))) {
      this.log('⚠️ unified-scheduler.js not found, showing basic status');
      this.showBasicStatus();
      return;
    }

    this.log('📊 获取调度器状态...');
    try {
      await this.runCommand('node', [schedulerPath, '--status']);
    } catch (error) {
      this.log(`❌ 获取状态失败: ${error.message}`);
      this.showBasicStatus();
    }
  }

  showBasicStatus() {
    const current = new Date();
    console.log(`
📊 基本状态信息
==============
当前时间: ${current.toISOString()}
工作目录: ${__dirname}
可用脚本:
  - 主爬虫: ${this.checkFileExists(path.join(__dirname, 'index.js')) ? '✅' : '❌'} index.js
  - Demp爬虫: ${this.checkFileExists(path.join(__dirname, 'demp/main.js')) ? '✅' : '❌'} demp/main.js
  - 统一调度器: ${this.checkFileExists(path.join(__dirname, 'unified-scheduler.js')) ? '✅' : '❌'} unified-scheduler.js
`);
  }

  async setupService() {
    this.log('⚙️ 设置系统服务...');
    
    // 检查操作系统
    const platform = process.platform;
    
    if (platform === 'darwin') {
      await this.setupMacOSService();
    } else if (platform === 'linux') {
      await this.setupLinuxService();
    } else {
      this.log('⚠️ 当前操作系统不支持自动服务设置，请手动配置');
      this.showManualServiceInstructions();
    }
  }

  async setupMacOSService() {
    const serviceName = 'com.newspaper-crawler.automation';
    const plistPath = path.join(process.env.HOME, 'Library/LaunchAgents', `${serviceName}.plist`);
    const scriptPath = path.join(__dirname, 'unified-scheduler.js');
    
    const plistContent = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>${serviceName}</string>
    <key>ProgramArguments</key>
    <array>
        <string>node</string>
        <string>${scriptPath}</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>WorkingDirectory</key>
    <string>${__dirname}</string>
    <key>StandardOutPath</key>
    <string>${path.join(__dirname, 'automation-logs/service-stdout.log')}</string>
    <key>StandardErrorPath</key>
    <string>${path.join(__dirname, 'automation-logs/service-stderr.log')}</string>
</dict>
</plist>`;

    try {
      // 确保LaunchAgents目录存在
      const launchAgentsDir = path.join(process.env.HOME, 'Library/LaunchAgents');
      await fs.mkdir(launchAgentsDir, { recursive: true });
      
      // 写入plist文件
      await fs.writeFile(plistPath, plistContent);
      
      this.log(`✅ 已创建服务文件: ${plistPath}`);
      this.log('💡 运行以下命令来启动服务:');
      console.log(`   launchctl load ${plistPath}`);
      console.log(`   launchctl start ${serviceName}`);
      console.log('\n💡 停止服务:');
      console.log(`   launchctl stop ${serviceName}`);
      console.log(`   launchctl unload ${plistPath}`);
      
    } catch (error) {
      this.log(`❌ 创建MacOS服务失败: ${error.message}`);
    }
  }

  async setupLinuxService() {
    const serviceName = 'newspaper-crawler-automation';
    const serviceFile = `/etc/systemd/system/${serviceName}.service`;
    const scriptPath = path.join(__dirname, 'unified-scheduler.js');
    
    const serviceContent = `[Unit]
Description=Newspaper Crawler Automation Service
After=network.target

[Service]
Type=simple
User=${process.env.USER}
WorkingDirectory=${__dirname}
ExecStart=node ${scriptPath}
Restart=always
RestartSec=10
StandardOutput=file:${path.join(__dirname, 'automation-logs/service-stdout.log')}
StandardError=file:${path.join(__dirname, 'automation-logs/service-stderr.log')}

[Install]
WantedBy=multi-user.target`;

    try {
      this.log('⚠️ 需要sudo权限创建系统服务');
      this.log(`请手动创建服务文件: ${serviceFile}`);
      console.log('\n服务文件内容:');
      console.log(serviceContent);
      console.log('\n启动命令:');
      console.log(`   sudo systemctl enable ${serviceName}`);
      console.log(`   sudo systemctl start ${serviceName}`);
      console.log(`   sudo systemctl status ${serviceName}`);
      
    } catch (error) {
      this.log(`❌ 创建Linux服务失败: ${error.message}`);
    }
  }

  showManualServiceInstructions() {
    console.log(`
🔧 手动服务设置说明
=================

要让爬虫自动化在系统启动时运行，请根据您的操作系统设置:

Windows:
1. 使用任务计划程序
2. 创建基本任务，设置在系统启动时运行
3. 操作: node ${path.join(__dirname, 'unified-scheduler.js')}

Linux (systemd):
1. 创建服务文件: /etc/systemd/system/newspaper-crawler.service
2. 使用 systemctl 管理服务

macOS (launchd):
1. 创建 plist 文件到 ~/Library/LaunchAgents/
2. 使用 launchctl 管理服务

或者使用 cron/crontab 设置定时任务:
# 每天凌晨2点执行
0 2 * * * cd ${__dirname} && node unified-scheduler.js --manual
`);
  }
}

// 显示帮助信息
function showHelp() {
  console.log(`
📰 爬虫自动化管理工具
===================

用法: node automation.js <命令> [选项]

命令:
  start           启动统一调度器 (默认)
  run             手动执行所有爬虫一次
  main [args...]  只运行主爬虫 (index.js)
  demp [args...]  只运行Demp爬虫
  status          显示调度器状态
  setup-service   设置系统服务
  help            显示此帮助信息

功能特性:
  🚀 统一调度器管理
  ⏰ 每日自动执行
  🔧 手动触发执行
  📊 状态监控
  🛡️ 系统服务集成

示例:
  node automation.js                    # 启动调度器
  node automation.js run                # 立即执行一次所有爬虫
  node automation.js main               # 只运行主爬虫
  node automation.js demp --status      # 运行demp爬虫并查看状态
  node automation.js status             # 查看调度器状态
  node automation.js setup-service      # 设置系统服务

快速上手:
  1. node automation.js setup-service   # 设置开机自启
  2. node automation.js run             # 测试执行
  3. node automation.js start           # 启动调度器
`);
}

// 主函数
async function main() {
  const args = process.argv.slice(2);
  const manager = new AutomationManager();

  if (args.length === 0 || args[0] === 'start') {
    // 默认启动调度器
    await manager.startUnifiedScheduler();
    
  } else if (args[0] === 'run') {
    // 手动执行所有爬虫
    await manager.manualRunAll();
    
  } else if (args[0] === 'main') {
    // 只运行主爬虫
    const mainArgs = args.slice(1);
    await manager.runMainCrawler(mainArgs);
    
  } else if (args[0] === 'demp') {
    // 只运行Demp爬虫
    const dempArgs = args.slice(1);
    await manager.runDempCrawler(dempArgs);
    
  } else if (args[0] === 'status') {
    // 显示状态
    await manager.showStatus();
    
  } else if (args[0] === 'setup-service') {
    // 设置系统服务
    await manager.setupService();
    
  } else if (args[0] === 'help' || args[0] === '--help' || args[0] === '-h') {
    // 显示帮助
    showHelp();
    
  } else {
    console.error(`❌ 未知命令: ${args[0]}`);
    console.error('使用 "node automation.js help" 查看帮助信息');
    process.exit(1);
  }
}

// 错误处理
process.on('uncaughtException', (error) => {
  console.error('💥 未捕获异常:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('💥 未处理的Promise拒绝:', reason);
  process.exit(1);
});

// 如果直接运行此文件，执行主函数
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => {
    console.error('❌ 执行失败:', error.message);
    process.exit(1);
  });
}

export default AutomationManager;
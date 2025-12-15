# 简化爬虫调度器使用指南

## 🚀 快速开始

### 1. 立即执行爬虫
```bash
# 使用脚本直接执行
node simple-crawler.js

# 或使用 npm 脚本
npm run crawler
```

### 2. 启动定时任务
```bash
# 启动定时任务（每天中午12:00执行）
node simple-crawler.js --cron

# 或使用 npm 脚本
npm run crawler:cron
```

## 📋 功能特点

- ✨ **智能跳过**：自动检查报纸最新日期，如果已是今天则跳过
- 🔄 **顺序执行**：先执行主爬虫(index.js)，再执行Demp爬虫(demp/crawler.js)
- 📝 **实时反馈**：显示执行进度和结果
- ⏰ **定时任务**：支持每天自动执行
- 🛑 **优雅停止**：支持Ctrl+C安全退出

## ⏰ 定时任务说明

- **执行时间**：每天中午12:00（北京时间）
- **停止方式**：按 Ctrl+C 停止定时任务
- **时区设置**：Asia/Shanghai
- **持续运行**：启动后会保持进程运行，等待下次执行

## 📊 执行流程

1. 检查所有报纸的最新日期
2. 跳过已经是今天的报纸
3. 执行主爬虫 (index.js)
4. 执行 Demp 爬虫 (demp/crawler.js)
5. 显示执行结果和统计信息

## 🛠️ 依赖

- `node-cron`: 定时任务调度
- 其他依赖：参考 package.json

## 📁 目录结构

- 日志目录: `./automation-logs/`
- 文章目录: `./demp/articles/`

## 🔧 命令行参数

- `-h, --help`: 显示帮助信息
- `--cron, --scheduler`: 启动定时任务模式

## 🎯 使用建议

- **首次使用**：建议先手动执行一次，确保配置正确
- **生产环境**：使用定时任务模式，配合 pm2 或 systemd 管理进程
- **监控日志**：定期查看 automation-logs 目录下的日志文件
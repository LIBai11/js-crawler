#!/bin/bash

# 报纸爬虫启动脚本
# 用法: ./scripts/start.sh [production|development]

set -e

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
ENV=${1:-production}

echo "🚀 启动报纸爬虫..."
echo "📂 项目目录: $PROJECT_DIR"
echo "🌍 环境: $ENV"

cd "$PROJECT_DIR"

# 设置环境变量
export NODE_ENV=$ENV
export TZ=Asia/Shanghai

# 检查Node.js版本
NODE_VERSION=$(node --version)
echo "📦 Node.js版本: $NODE_VERSION"

# 检查必要的文件
echo "🔍 检查必要文件..."
required_files=(
    "scheduler.js"
    "crawler.js" 
    "newspaper_title_content_paths.json"
    "newspaper_urls.json"
)

for file in "${required_files[@]}"; do
    if [ ! -f "$file" ]; then
        echo "❌ 缺少必要文件: $file"
        exit 1
    fi
done

# 创建必要的目录
echo "📁 创建目录结构..."
mkdir -p articles logs backups tmp config

# 检查并创建环境配置文件
if [ ! -f ".env" ]; then
    if [ -f ".env.example" ]; then
        echo "📋 复制环境配置模板..."
        cp .env.example .env
        echo "⚠️  请编辑 .env 文件配置相关参数"
    else
        echo "⚠️  未找到 .env 文件，使用默认配置"
    fi
fi

# 检查进程是否已在运行
PID_FILE="$PROJECT_DIR/crawler.pid"
if [ -f "$PID_FILE" ]; then
    OLD_PID=$(cat "$PID_FILE")
    if ps -p $OLD_PID > /dev/null 2>&1; then
        echo "⚠️  爬虫进程已在运行 (PID: $OLD_PID)"
        echo "   使用 ./scripts/stop.sh 停止现有进程"
        exit 1
    else
        echo "🧹 清理旧的PID文件"
        rm -f "$PID_FILE"
    fi
fi

# 启动爬虫调度器
echo "▶️  启动调度器..."
if [ "$ENV" = "development" ]; then
    # 开发模式 - 前台运行
    echo "🔧 开发模式 - 前台运行"
    node scheduler.js
else
    # 生产模式 - 后台运行
    echo "🏭 生产模式 - 后台运行"
    nohup node scheduler.js > logs/scheduler.log 2>&1 &
    
    # 记录PID
    echo $! > "$PID_FILE"
    
    echo "✅ 爬虫调度器已启动 (PID: $!)"
    echo "📋 PID文件: $PID_FILE"
    echo "📝 日志文件: logs/scheduler.log"
    echo ""
    echo "监控命令:"
    echo "  查看状态: ./scripts/status.sh"
    echo "  查看日志: ./scripts/logs.sh"
    echo "  停止服务: ./scripts/stop.sh"
fi
#!/bin/bash

# 报纸爬虫重启脚本

set -e

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"

echo "🔄 重启报纸爬虫..."

# 先停止服务
echo "1️⃣ 停止现有服务..."
"$SCRIPT_DIR/stop.sh" || {
    echo "⚠️  停止服务时出现错误，继续启动新服务..."
}

# 等待一秒确保完全停止
sleep 2

# 启动服务
echo ""
echo "2️⃣ 启动服务..."
"$SCRIPT_DIR/start.sh" "$@"
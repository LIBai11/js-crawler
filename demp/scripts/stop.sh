#!/bin/bash

# 报纸爬虫停止脚本

set -e

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

echo "🛑 停止报纸爬虫..."

cd "$PROJECT_DIR"

PID_FILE="$PROJECT_DIR/crawler.pid"

if [ ! -f "$PID_FILE" ]; then
    echo "❌ 未找到PID文件，爬虫可能未在运行"
    exit 1
fi

PID=$(cat "$PID_FILE")

if ! ps -p $PID > /dev/null 2>&1; then
    echo "❌ 进程 (PID: $PID) 不存在，可能已停止"
    rm -f "$PID_FILE"
    exit 1
fi

echo "📍 找到爬虫进程 (PID: $PID)"

# 优雅停止
echo "⏳ 发送SIGTERM信号..."
kill -TERM $PID

# 等待进程结束
TIMEOUT=30
COUNT=0
while ps -p $PID > /dev/null 2>&1; do
    if [ $COUNT -ge $TIMEOUT ]; then
        echo "⚠️  优雅停止超时，强制终止进程..."
        kill -KILL $PID
        break
    fi
    
    echo "   等待进程结束... ($COUNT/$TIMEOUT)"
    sleep 1
    COUNT=$((COUNT + 1))
done

# 验证进程已停止
if ps -p $PID > /dev/null 2>&1; then
    echo "❌ 无法停止进程"
    exit 1
else
    echo "✅ 爬虫进程已停止"
fi

# 清理PID文件
rm -f "$PID_FILE"

echo "🧹 清理完成"
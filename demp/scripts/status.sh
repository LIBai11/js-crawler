#!/bin/bash

# 报纸爬虫状态检查脚本

set -e

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

echo "📊 报纸爬虫状态检查"
echo "===================="

cd "$PROJECT_DIR"

PID_FILE="$PROJECT_DIR/crawler.pid"

# 检查进程状态
if [ -f "$PID_FILE" ]; then
    PID=$(cat "$PID_FILE")
    if ps -p $PID > /dev/null 2>&1; then
        echo "✅ 服务状态: 运行中"
        echo "📍 进程ID: $PID"
        
        # 获取进程信息
        PROCESS_INFO=$(ps -p $PID -o pid,ppid,etime,pcpu,pmem,command --no-headers)
        echo "💻 进程信息: $PROCESS_INFO"
        
        # 获取启动时间
        if command -v stat > /dev/null 2>&1; then
            if [[ "$OSTYPE" == "darwin"* ]]; then
                START_TIME=$(stat -f "%Sm" -t "%Y-%m-%d %H:%M:%S" "$PID_FILE")
            else
                START_TIME=$(stat -c "%y" "$PID_FILE" | cut -d'.' -f1)
            fi
            echo "🚀 启动时间: $START_TIME"
        fi
    else
        echo "❌ 服务状态: 已停止 (PID文件存在但进程不存在)"
        echo "🧹 清理无效的PID文件..."
        rm -f "$PID_FILE"
    fi
else
    echo "❌ 服务状态: 未运行"
fi

echo ""

# 检查日志文件
echo "📝 日志文件状态"
echo "----------------"
LOG_DIR="$PROJECT_DIR/logs"
if [ -d "$LOG_DIR" ]; then
    LOG_FILES=$(find "$LOG_DIR" -name "*.log" -type f 2>/dev/null | head -10)
    if [ -n "$LOG_FILES" ]; then
        echo "$LOG_FILES" | while read -r logfile; do
            if [ -f "$logfile" ]; then
                SIZE=$(ls -lh "$logfile" | awk '{print $5}')
                MODIFIED=$(ls -l "$logfile" | awk '{print $6, $7, $8}')
                echo "  📄 $(basename "$logfile"): $SIZE ($MODIFIED)"
            fi
        done
    else
        echo "  📭 没有找到日志文件"
    fi
else
    echo "  📂 日志目录不存在"
fi

echo ""

# 检查存储空间
echo "💾 存储空间状态"
echo "----------------"
ARTICLES_DIR="$PROJECT_DIR/articles"
if [ -d "$ARTICLES_DIR" ]; then
    if command -v du > /dev/null 2>&1; then
        ARTICLES_SIZE=$(du -sh "$ARTICLES_DIR" 2>/dev/null | cut -f1)
        ARTICLES_COUNT=$(find "$ARTICLES_DIR" -name "*.json" -type f 2>/dev/null | wc -l | tr -d ' ')
        echo "  📰 文章目录: $ARTICLES_SIZE ($ARTICLES_COUNT 个文件)"
    fi
    
    # 显示最近的文章
    RECENT_ARTICLES=$(find "$ARTICLES_DIR" -name "*.json" -type f -mtime -1 2>/dev/null | head -5)
    if [ -n "$RECENT_ARTICLES" ]; then
        echo "  🕐 最近24小时的文章:"
        echo "$RECENT_ARTICLES" | while read -r article; do
            RELATIVE_PATH=$(echo "$article" | sed "s|$PROJECT_DIR/||")
            echo "    - $RELATIVE_PATH"
        done
    fi
else
    echo "  📂 文章目录不存在"
fi

# 检查磁盘空间
if command -v df > /dev/null 2>&1; then
    DISK_USAGE=$(df -h "$PROJECT_DIR" | tail -1 | awk '{print $5}')
    echo "  💿 磁盘使用率: $DISK_USAGE"
fi

echo ""

# 检查配置文件
echo "⚙️  配置文件状态"
echo "----------------"
CONFIG_FILES=(
    ".env:环境配置"
    "newspaper_title_content_paths.json:标题内容路径配置"
    "newspaper_urls.json:报纸URL配置"
)

for config_info in "${CONFIG_FILES[@]}"; do
    FILE=$(echo "$config_info" | cut -d':' -f1)
    DESC=$(echo "$config_info" | cut -d':' -f2)
    
    if [ -f "$FILE" ]; then
        SIZE=$(ls -lh "$FILE" | awk '{print $5}')
        MODIFIED=$(ls -l "$FILE" | awk '{print $6, $7, $8}')
        echo "  ✅ $DESC: $SIZE ($MODIFIED)"
    else
        echo "  ❌ $DESC: 文件不存在"
    fi
done

echo ""

# 网络连接检查
echo "🌐 网络连接状态"
echo "----------------"
TEST_URLS=(
    "https://r.jina.ai"
    "https://ark.cn-beijing.volces.com"
)

for url in "${TEST_URLS[@]}"; do
    if command -v curl > /dev/null 2>&1; then
        if curl -s --connect-timeout 5 "$url" > /dev/null 2>&1; then
            echo "  ✅ $url: 可访问"
        else
            echo "  ❌ $url: 无法访问"
        fi
    else
        echo "  ❓ $url: 无法测试 (curl未安装)"
    fi
done

echo ""

# 显示快捷操作提示
echo "🔧 快捷操作"
echo "----------"
if [ -f "$PID_FILE" ] && ps -p $(cat "$PID_FILE") > /dev/null 2>&1; then
    echo "  查看实时日志: ./scripts/logs.sh"
    echo "  停止服务: ./scripts/stop.sh"
    echo "  重启服务: ./scripts/restart.sh"
else
    echo "  启动服务: ./scripts/start.sh"
fi
echo "  手动执行: node scheduler.js --manual"
#!/bin/bash

# 报纸爬虫日志查看脚本

set -e

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
LOG_DIR="$PROJECT_DIR/logs"

# 解析命令行参数
FOLLOW=false
LINES=50
LOG_TYPE=""

while [[ $# -gt 0 ]]; do
    case $1 in
        -f|--follow)
            FOLLOW=true
            shift
            ;;
        -n|--lines)
            LINES="$2"
            shift 2
            ;;
        -t|--type)
            LOG_TYPE="$2"
            shift 2
            ;;
        -h|--help)
            echo "用法: $0 [选项]"
            echo ""
            echo "选项:"
            echo "  -f, --follow       实时跟踪日志"
            echo "  -n, --lines NUM    显示最后NUM行 (默认: 50)"
            echo "  -t, --type TYPE    日志类型 (scheduler|crawler|app|all)"
            echo "  -h, --help         显示帮助信息"
            echo ""
            echo "示例:"
            echo "  $0                 显示最新的日志"
            echo "  $0 -f              实时跟踪所有日志"
            echo "  $0 -n 100          显示最后100行"
            echo "  $0 -t scheduler    只显示调度器日志"
            exit 0
            ;;
        *)
            echo "未知参数: $1"
            echo "使用 -h 查看帮助"
            exit 1
            ;;
    esac
done

echo "📝 报纸爬虫日志查看器"
echo "==================="

cd "$PROJECT_DIR"

# 检查日志目录
if [ ! -d "$LOG_DIR" ]; then
    echo "❌ 日志目录不存在: $LOG_DIR"
    exit 1
fi

# 获取今天的日期
TODAY=$(date +%Y-%m-%d)

# 根据日志类型选择要查看的文件
LOG_FILES=()

case "$LOG_TYPE" in
    "scheduler")
        LOG_FILES+=("$LOG_DIR/scheduler-$TODAY.log")
        ;;
    "crawler")
        LOG_FILES+=("$LOG_DIR/crawler-$TODAY.log")
        ;;
    "app")
        LOG_FILES+=("$LOG_DIR/app-$TODAY.log")
        ;;
    "")
        # 默认显示所有今日日志
        for pattern in "scheduler" "crawler" "app"; do
            file="$LOG_DIR/$pattern-$TODAY.log"
            if [ -f "$file" ]; then
                LOG_FILES+=("$file")
            fi
        done
        
        # 如果没有今日日志，查找最近的日志文件
        if [ ${#LOG_FILES[@]} -eq 0 ]; then
            mapfile -t LOG_FILES < <(find "$LOG_DIR" -name "*.log" -type f -mtime -7 | sort -r | head -5)
        fi
        ;;
    *)
        echo "❌ 未知的日志类型: $LOG_TYPE"
        echo "支持的类型: scheduler, crawler, app"
        exit 1
        ;;
esac

# 检查是否找到日志文件
if [ ${#LOG_FILES[@]} -eq 0 ]; then
    echo "❌ 没有找到匹配的日志文件"
    echo ""
    echo "可用的日志文件:"
    if [ -d "$LOG_DIR" ]; then
        ls -la "$LOG_DIR"/*.log 2>/dev/null || echo "  (无)"
    fi
    exit 1
fi

# 显示要查看的日志文件
echo "📂 日志文件:"
for file in "${LOG_FILES[@]}"; do
    if [ -f "$file" ]; then
        SIZE=$(ls -lh "$file" | awk '{print $5}')
        echo "  - $(basename "$file") ($SIZE)"
    fi
done

echo ""

# 创建临时函数来格式化日志输出
format_log_line() {
    local line="$1"
    local file="$2"
    
    # 尝试解析JSON格式的日志
    if echo "$line" | grep -q '^{.*}$'; then
        # JSON格式日志
        if command -v jq > /dev/null 2>&1; then
            echo "$line" | jq -r '"\(.timestamp) [\(.level)] [\(.category)] \(.message)"' 2>/dev/null || echo "$line"
        else
            echo "$line"
        fi
    else
        # 纯文本格式日志
        echo "$line"
    fi
}

# 查看日志
if [ "$FOLLOW" = true ]; then
    echo "👁️  实时跟踪日志 (Ctrl+C 退出)..."
    echo ""
    
    # 使用tail -f跟踪多个文件
    if [ ${#LOG_FILES[@]} -eq 1 ]; then
        tail -f "${LOG_FILES[0]}"
    else
        # 多个文件时，使用tail -f显示文件名
        tail -f "${LOG_FILES[@]}"
    fi
else
    echo "📖 显示最后 $LINES 行日志..."
    echo ""
    
    # 显示静态日志
    for file in "${LOG_FILES[@]}"; do
        if [ -f "$file" ]; then
            if [ ${#LOG_FILES[@]} -gt 1 ]; then
                echo "==> $(basename "$file") <=="
            fi
            
            # 读取最后N行并格式化
            tail -n "$LINES" "$file" | while IFS= read -r line; do
                format_log_line "$line" "$file"
            done
            
            if [ ${#LOG_FILES[@]} -gt 1 ]; then
                echo ""
            fi
        else
            echo "⚠️  文件不存在: $(basename "$file")"
        fi
    done
fi
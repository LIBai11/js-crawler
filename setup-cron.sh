#!/bin/bash

# 定时任务设置脚本
# 每天10:00执行daily-task.cjs

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DAILY_TASK_SCRIPT="$SCRIPT_DIR/daily-task.cjs"
LOG_DIR="$SCRIPT_DIR/demp/logs"

echo "设置每日定时任务..."
echo "脚本路径: $DAILY_TASK_SCRIPT"

# 检查脚本是否存在
if [ ! -f "$DAILY_TASK_SCRIPT" ]; then
    echo "错误: 找不到 daily-task.cjs 脚本"
    exit 1
fi

# 确保日志目录存在
mkdir -p "$LOG_DIR"

# 获取当前crontab
TEMP_CRON=$(mktemp)
crontab -l 2>/dev/null > "$TEMP_CRON" || true

# 检查是否已存在相同的任务
if grep -q "daily-task" "$TEMP_CRON"; then
    echo "发现已存在的定时任务，将更新..."
    # 删除已存在的任务
    grep -v "daily-task" "$TEMP_CRON" > "${TEMP_CRON}.tmp"
    mv "${TEMP_CRON}.tmp" "$TEMP_CRON"
fi

# 添加新的定时任务 - 每天10:00执行
# 使用node的完整路径，避免cron环境中找不到node的问题
NODE_PATH="$(command -v node || true)"
if [ -z "$NODE_PATH" ]; then
    for candidate in "/opt/homebrew/bin/node" "/usr/local/bin/node" "/usr/bin/node"; do
        if [ -x "$candidate" ]; then
            NODE_PATH="$candidate"
            break
        fi
    done
fi

if [ -z "$NODE_PATH" ]; then
    echo "错误: 未找到 node 可执行文件，请安装 Node.js 或手动修改脚本中的 NODE_PATH。"
    exit 1
fi

echo "0 10 * * * $NODE_PATH $DAILY_TASK_SCRIPT >> $LOG_DIR/cron.log 2>&1" >> "$TEMP_CRON"

# 安装新的crontab
crontab "$TEMP_CRON"

# 清理临时文件
rm "$TEMP_CRON"

echo "定时任务设置完成！"
echo "任务详情:"
echo "  执行时间: 每天 10:00"
echo "  执行脚本: $DAILY_TASK_SCRIPT"
echo "  日志文件: $LOG_DIR/cron.log"
echo ""
echo "当前的crontab任务:"
crontab -l

echo ""
echo "如需取消定时任务，请运行:"
echo "  crontab -e"
echo "然后删除包含 'daily-task' 的行"
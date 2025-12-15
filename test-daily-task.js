#!/usr/bin/env node

const DailyTaskRunner = require('./daily-task');

console.log('开始测试每日任务脚本...\n');

const runner = new DailyTaskRunner();
runner.run().then(() => {
    console.log('\n测试完成！');
    process.exit(0);
}).catch((error) => {
    console.error('\n测试失败:', error);
    process.exit(1);
});
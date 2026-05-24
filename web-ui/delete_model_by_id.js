// 删除configs.json中指定ID的模型配置
const fs = require('fs');
const path = require('path');

// 配置文件路径
const CONFIGS_PATH = path.join(__dirname, 'frontend', 'config', 'configs.json');

// 要删除的模型ID
const MODEL_ID_TO_DELETE = 'https://api.chatanywhere.tech/v11111'; // 替换为你要删除的ID

// 读取配置文件
fs.readFile(CONFIGS_PATH, 'utf8', (err, data) => {
  if (err) {
    console.error('读取配置文件失败:', err);
    return;
  }

  try {
    // 解析JSON
    const configs = JSON.parse(data);

    // 记录删除前的配置数量
    const originalLength = configs.configs.length;

    // 过滤掉指定ID的模型
    configs.configs = configs.configs.filter(model => model.id !== MODEL_ID_TO_DELETE);

    // 检查是否有模型被删除
    if (configs.configs.length === originalLength) {
      console.log(`未找到ID为 '${MODEL_ID_TO_DELETE}' 的模型`);
      return;
    }

    // 写入更新后的配置
    fs.writeFile(CONFIGS_PATH, JSON.stringify(configs, null, 2), 'utf8', (writeErr) => {
      if (writeErr) {
        console.error('写入配置文件失败:', writeErr);
        return;
      }

      console.log(`成功删除ID为 '${MODEL_ID_TO_DELETE}' 的模型`);
      console.log(`删除后剩余模型数量: ${configs.configs.length}`);
    });
  } catch (parseErr) {
    console.error('解析配置文件失败:', parseErr);
  }
});

// 使用说明:
// 1. 将此脚本保存为delete_model_by_id.js
// 2. 修改MODEL_ID_TO_DELETE变量为你要删除的模型ID
// 3. 在命令行中运行: node delete_model_by_id.js
// 4. 脚本会自动删除configs.json中指定ID的模型配置
// 5. 检查控制台输出以确认删除结果
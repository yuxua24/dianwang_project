const fs = require('fs');
const path = require('path');

// 定义配置文件路径
const CONFIGS_FILE_PATH = path.join(__dirname, 'frontend', 'config', 'configs.json');

// 备份文件路径
const BACKUP_FILE_PATH = path.join(__dirname, 'frontend', 'config', 'configs_backup.json');

/**
 * 删除configs数组中每个元素的id字段及相关项
 */
function removeIdsFromConfigs() {
    try {
        // 读取配置文件
        const configsData = fs.readFileSync(CONFIGS_FILE_PATH, 'utf8');
        const configs = JSON.parse(configsData);

        // 创建备份
        fs.writeFileSync(BACKUP_FILE_PATH, configsData, 'utf8');
        console.log(`已创建配置文件备份: ${BACKUP_FILE_PATH}`);

        // 检查是否存在configs数组
        if (!Array.isArray(configs.configs)) {
            console.error('配置文件中未找到有效的configs数组');
            return;
        }

        // 遍历configs数组，删除id字段及相关项
        const updatedConfigs = configs.configs.map(item => {
            // 创建一个新对象，排除id字段
            const { id, ...rest } = item;
            return rest;
        });

        // 更新配置对象
        configs.configs = updatedConfigs;

        // 将修改后的配置写回文件
        fs.writeFileSync(CONFIGS_FILE_PATH, JSON.stringify(configs, null, 2), 'utf8');
        console.log(`已成功删除所有configs项中的id字段及相关项`);
        console.log(`修改后的配置文件: ${CONFIGS_FILE_PATH}`);

    } catch (error) {
        console.error('处理配置文件时出错:', error.message);
    }
}

// 执行函数
removeIdsFromConfigs();

/**
 * 使用说明:
 * 1. 本脚本会删除frontend/config/configs.json文件中configs数组每一项的id字段及相关项
 * 2. 运行前会自动创建备份文件: frontend/config/configs_backup.json
 * 3. 确保具有文件读写权限
 * 4. 运行方式: 在项目根目录执行 node remove_ids_from_configs.js
 */
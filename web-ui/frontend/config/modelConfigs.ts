// 大模型配置文件
import configsData from './configs.json';
import { message } from 'antd';

// 导出默认配置和工具函数
const defaultConfig = configsData.defaultConfig;

// 获取模型配置的方法 - 注意：不再通过id获取
const getModelConfigByName = (name: string) => {
  return configsData.configs.find(config => config.name === name);
};

// 获取所有模型列表
const getAllModels = () => {
  return configsData.configs.map(config => ({
    name: config.name,
    icon: config.icon,
    selectedColor: config.selectedColor,
    modelName: config.modelName,
    modelProvider: config.modelProvider,
    baseUrl: config.baseUrl,
    embeddingModel: config.embeddingModel,
    embeddingDim: config.embeddingDim
  }));
};

// 获取所有配置
const getAllConfigs = () => {
  return configsData.configs;
};

// 添加新配置 - 移除id字段的处理
const addConfig = (newConfig: any) => {
  // 删除可能存在的id字段
  if (newConfig.id) {
    delete newConfig.id;
  }
  configsData.configs.push(newConfig);
  // 注意：在实际应用中，这里需要将更改保存到文件
  return newConfig;
};

// 保存配置到文件系统
const saveConfigToFile = () => {
  // 在浏览器环境中无法直接写入文件系统
  // 这里模拟保存操作，实际应用中应通过后端API实现
  console.log('配置已保存到内存，在实际应用中应通过后端API保存到文件');
  // 为了演示目的，我们可以显示一个提示
  message.success('配置已保存');
  return true;
};

// 保存配置 - 不再使用id进行匹配
const saveConfig = (updatedConfig: any) => {
  // 删除可能存在的id字段
  if (updatedConfig.id) {
    delete updatedConfig.id;
  }

  const index = configsData.configs.findIndex(c => c.name === updatedConfig.name);
  if (index !== -1) {
    configsData.configs[index] = updatedConfig;
    saveConfigToFile();
    return true;
  }
  return false;
}

// 删除配置 - 不再使用id进行删除
const deleteConfig = async (name: string) => {
  try {
    const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:8000';
    // 对模型名称进行URL编码以处理特殊字符
    const encodedName = encodeURIComponent(name);
    console.log(`尝试删除模型，名称: ${name}`);
    console.log(`编码后的名称: ${encodedName}`);
    console.log(`请求URL: ${SERVER_URL}/models/${encodedName}`);
    
    const response = await fetch(`${SERVER_URL}/models/${encodedName}`, {      
      method: 'DELETE',
    });
    
    console.log(`响应状态码: ${response.status}`);
    
    if (!response.ok) {
      throw new Error(`HTTP错误，状态码: ${response.status}`);
    }
    
    const data = await response.json();
    console.log('响应数据:', data);
    
    if (data.success) {
      // 从内存中删除配置
      const index = configsData.configs.findIndex(c => c.name === name);
      if (index !== -1) {
        configsData.configs.splice(index, 1);
        message.success('模型删除成功');
        return true;
      } else {
        console.warn(`模型名称 ${name} 在内存中未找到`);
        message.warning('模型已从服务器删除，但本地缓存未找到');
        return true;
      }
    } else {
      console.error('删除失败:', data.message);
      message.error(data.message || '删除模型失败');
    }
  } catch (error: any) {
    console.error('删除模型失败:', error);
    message.error(`删除模型失败: ${error.message}`);
    return false;
  }
};

// 导出所有函数

export {
  defaultConfig,
  getModelConfigByName,
  getAllModels,
  getAllConfigs,
  addConfig,
  saveConfig,
  deleteConfig
};
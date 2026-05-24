import React, { useState } from 'react';
import { Button, Form, Input, message } from 'antd';
import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { SERVER_URL } from '../../utils';
import './index.css';

const AddModel = () => {
  const [form] = Form.useForm();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  

  const handleSubmit = async (values) => {
    try {
      setLoading(true);
      console.log('提交的模型数据:', values);

      // 数据验证
      if (!values.name?.trim()) {
        message.error('请输入有效的模型名称');
        return;
      }
      if (!values.apiKey?.trim()) {
        message.error('请输入有效的API密钥');
        return;
      }
      if (!values.modelProvider) {
        message.error('请选择模型提供商');
        return;
      }
      if (!values.modelName?.trim()) {
        message.error('请输入有效的模型名称(API使用)');
        return;
      }
      if (!values.baseUrl?.trim()) {
        message.error('请输入有效的API基础URL');
        return;
      }
      if (!/^https?:\/\/.+/.test(values.baseUrl)) {
        message.error('API基础URL格式无效，请以http://或https://开头');
        return;
      }
      if (!values.embeddingModel) {
        message.error('请输入嵌入模型');
        return;
      }
      if (!values.embeddingDim || isNaN(parseInt(values.embeddingDim, 10)) || parseInt(values.embeddingDim, 10) <= 0) {
        message.error('请输入有效的嵌入维度值');
        return;
      }

      const maxTokens = parseInt(values.maxTokens, 10);
      if (isNaN(maxTokens) || maxTokens <= 0) {
        message.error('请输入有效的最大tokens值');
        return;
      }

      const temperature = parseFloat(values.temperature);
      if (isNaN(temperature) || temperature < 0 || temperature > 2) {
        message.error('请输入有效的温度值(0-2之间)');
        return;
      }

      // 调用后端API添加模型
      const response = await fetch(`${SERVER_URL}/models`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
              name: values.name.trim(),
              apiKey: values.apiKey.trim(),
              modelProvider: values.modelProvider,
              modelName: values.modelName.trim(),
              baseUrl: values.baseUrl.trim(),
              maxTokens: maxTokens,
              temperature: temperature,
              embeddingModel: values.embeddingModel,
              embeddingDim: parseInt(values.embeddingDim, 10)
            }),
      });

      console.log('API响应状态:', response.status);

      let data;
      try {
        data = await response.json();
        console.log('API响应数据:', data);
      } catch (jsonError) {
        console.error('解析响应失败:', jsonError);
        message.error('服务器响应格式错误');
        return;
      }

      if (response.ok) {
        if (data?.success) {
          message.success('模型添加成功！');
          // 跳转到首页
          navigate('/');
        } else {
          message.error('添加模型失败：' + (data?.message || '未知错误'));
        }
      } else {
        message.error(`请求失败: ${response.status} ${response.statusText || '未知错误'}`);
      }
    } catch (error) {
      console.error('添加模型异常:', error);
      message.error('添加模型失败：' + (error.message || '网络异常'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 max-w-none mx-auto bg-white rounded-lg shadow-md mt-8 w-full max-w-5xl">
      <div className="flex items-center mb-6">
  <Button
    type="primary"
    icon={<ArrowLeft size={16} />}
    onClick={() => navigate(-1)}
    className="mr-4"
    style={{ backgroundColor: '#1890ff', borderColor: '#1890ff' }}
  >
    返回
  </Button>
  <h1 className="text-2xl font-bold text-gray-800">添加新模型</h1>
</div>
      <Form
  form={form}
  layout="vertical"
  onFinish={handleSubmit}
  initialValues={{
    maxTokens: '2000',
    temperature: '0.7',
  }}
>
        <Form.Item
          name="name"
          label="名称"
          rules={[{ required: true, message: '请输入模型名称' }]}
        >
          <Input placeholder="例如：自定义模型" />
        </Form.Item>

        <Form.Item
          name="modelProvider"
          label="模型提供商"
          rules={[{ required: true, message: '请输入模型提供商' }]}
        >
          <Input placeholder="例如：openai" />
        </Form.Item>

        <Form.Item
          name="modelName"
          label="模型名称"
          rules={[{ required: true, message: '请输入模型名称' }]}
        >
          <Input placeholder="例如：gpt-4" />
        </Form.Item>

        <Form.Item
          name="baseUrl"
          label="API基础URL"
          rules={[{ required: true, message: '请输入API基础URL' }]}
        >
          <Input placeholder="例如：https://api.openai.com/v1" />
        </Form.Item>

        <Form.Item
          name="apiKey"
          label="API密钥"
          rules={[{ required: true, message: '请输入API密钥' }]}
        >
          <Input.Password placeholder="输入API密钥" />
        </Form.Item>

        <Form.Item
          name="maxTokens"
          label="最大 tokens"
          rules={[{ required: true, message: '请输入最大tokens' }]}
        >
          <Input type="number" placeholder="例如：2000" />
        </Form.Item>

        <Form.Item
          name="temperature"
          label="温度值"
          rules={[{ required: true, message: '请输入温度值' }]}
        >
          <Input type="number" step="0.1" placeholder="例如：0.7" />
        </Form.Item>

        <Form.Item
          name="embeddingModel"
          label="嵌入模型"
          rules={[{ required: true, message: '请输入嵌入模型' }]}
        >
          <Input placeholder="例如：text-embedding-3-small" />
        </Form.Item>

        <Form.Item
          name="embeddingDim"
          label="嵌入维度"
          rules={[{ required: true, message: '请输入嵌入维度' }]}
        >
          <Input
            type="number"
            placeholder="例如：1536"
            min={1}
          />
        </Form.Item>





        <Form.Item className="mt-6">
          <Button type="primary" htmlType="submit" loading={loading} block>
            添加模型
          </Button>
        </Form.Item>
      </Form>
    </div>
  );
};

export default AddModel;
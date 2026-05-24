import React, { useState, useEffect, useRef } from 'react';
import { Steps, message } from 'antd';

// 服务器URL配置
import { SERVER_URL } from '../../../utils/index';

const ClickableSteps = () => {
  const [current, setCurrent] = useState(0);

  return (
    <div>
      <Steps current={current} onChange={setCurrent} style={{ maxWidth: 300, margin: '20px auto', borderRadius: 8, padding: '10px' }}>
        <Steps.Step title="文件上传" />
        <Steps.Step title="结果展示" />
      </Steps>
      <div className="min-h-screen">{current === 0 ? <DocumentManager setCurrent={setCurrent}/> : <ResultShow setCurrent={setCurrent}/>}</div>
    </div>
  );
};

// 页面二：结果展示
const ResultShow = ({ setCurrent }) => {
  const modelColors = [
    '#D7F0E9', // 轻绿色 1
    '#A7E4D4', // 轻绿色 2
    '#B3E5D3', // 轻绿色 3
  ];
  const [data, setData] = useState([]);

  const fetchData = async () => {
    const fetchedData = [
      {
        id: 1,
        filename: 'file1.txt',
        qa_pair: '问：React 是什么？\n答：React 是一个用于构建用户界面的 JavaScript 库。',
        evaluations: [
          {
            model: '模型A',
            relevance: 8,
            completeness: 9,
            accuracy: 9,
            rationality: 8,
            objectivity: 9,
            avg_rating: 8.5,
          },
          {
            model: '模型B',
            relevance: 7,
            completeness: 8,
            accuracy: 8,
            rationality: 7,
            objectivity: 8,
            avg_rating: 7.6,
          },
          {
            model: '模型C',
            relevance: 9,
            completeness: 9,
            accuracy: 10,
            rationality: 9,
            objectivity: 9,
            avg_rating: 9.2,
          },
        ],
      },
      // 其他数据保持不变...
    ];
    setData(fetchedData);
  };

  useEffect(() => {
    fetchData();
  }, []);

  return (
    <div className="min-h-screen relative max-w-7xl mx-auto">
      {/* 结果展示区 */}
      <div className="bg-[#D7ECEB] rounded-xl p-6">
        <div className="flex justify-between items-center mb-6">
          <div className="text-2xl font-semibold text-[#34B4AC]">结果展示</div>
        </div>

        <div className="overflow-x-auto">
          {/* 设置最大高度，确保表格显示6行，超出时显示滚动条 */}
          <div className="max-h-[650px] overflow-y-auto">
            <table className="w-full table-fixed">
              <thead>
                <tr className="border-b border-[#00A096]">
                  <th className="w-[60%] text-left py-3 px-4 font-semibold text-[#34B4AC]">问答对</th>
                  <th className="w-[80px] text-left py-3 px-4 font-semibold text-[#34B4AC]">模型</th>
                  <th className="w-[80px] text-left py-3 px-4 font-semibold text-[#34B4AC]">相关度</th>
                  <th className="w-[80px] text-left py-3 px-4 font-semibold text-[#34B4AC]">完整度</th>
                  <th className="w-[80px] text-left py-3 px-4 font-semibold text-[#34B4AC]">准确度</th>
                  <th className="w-[80px] text-left py-3 px-4 font-semibold text-[#34B4AC]">合理性</th>
                  <th className="w-[80px] text-left py-3 px-4 font-semibold text-[#34B4AC]">客观性</th>
                  <th className="w-[80px] text-left py-3 px-4 font-semibold text-[#34B4AC]">平均评分</th>
                </tr>
              </thead>
              <tbody>
                {data.map(({ id, filename, qa_pair, evaluations }) =>
                  evaluations.map((evalItem, idx) => {
                    // 设置不同的淡绿色背景颜色
                    const modelColors = ['#A0D8D3', '#8DD4D1', '#6BCBC0']; // 不同的淡绿色
                    const scoreColor = modelColors[idx % modelColors.length]; // 使用模型对应的颜色
                    return (
                      <tr
                        key={`${id}-${evalItem.model}`}
                        style={{
                          backgroundColor: '#D7ECEB', // 背景色为 #D7ECEB
                        }}
                      >
                        {idx === 0 && (
                          <>
                            <td
                              className="border-b px-0 py-2 align-top"
                              rowSpan={evaluations.length}
                            >
                              <textarea
                                value={qa_pair}
                                readOnly
                                className="w-full h-24 px-2 py-1 border border-[#08A496] bg-[#D7ECEB] text-xs text-[#000000] resize-none rounded-lg focus:outline-none"
                              />
                            </td>
                          </>
                        )}
                        <td
                          className="border-b px-2 py-2 text-center"
                          style={{
                            backgroundColor: scoreColor, // 每个模型有不同的背景色
                            color: 'white', // 文字改为白色，以便于阅读
                          }}
                        >
                          {evalItem.model}
                        </td>
                        <td
                          className="border-b px-2 py-2 text-center"
                          style={{ backgroundColor: scoreColor, color: 'white' }}
                        >
                          {evalItem.relevance.toFixed(2)}
                        </td>
                        <td
                          className="border-b px-2 py-2 text-center"
                          style={{ backgroundColor: scoreColor, color: 'white' }}
                        >
                          {evalItem.completeness.toFixed(2)}
                        </td>
                        <td
                          className="border-b px-2 py-2 text-center"
                          style={{ backgroundColor: scoreColor, color: 'white' }}
                        >
                          {evalItem.accuracy.toFixed(2)}
                        </td>
                        <td
                          className="border-b px-2 py-2 text-center"
                          style={{ backgroundColor: scoreColor, color: 'white' }}
                        >
                          {evalItem.rationality.toFixed(2)}
                        </td>
                        <td
                          className="border-b px-2 py-2 text-center"
                          style={{ backgroundColor: scoreColor, color: 'white' }}
                        >
                          {evalItem.objectivity.toFixed(2)}
                        </td>
                        <td
                          className="border-b px-2 py-2 text-center"
                          style={{ backgroundColor: scoreColor, color: 'white' }}
                        >
                          {evalItem.avg_rating.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

// 页面一：文件上传
const DocumentManager = ({ setCurrent }) => {
  const [files, setFiles] = useState([]);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef(null);
  const wsRef = useRef(null);

  // 获取已上传的文件列表
  useEffect(() => {
    fetchFiles();
    connectWebSocket();

    // 清理函数
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);

  // 建立WebSocket连接
  const connectWebSocket = () => {
    try {
      const wsUrl = SERVER_URL.replace('http', 'ws') + '/ws';
      wsRef.current = new WebSocket(wsUrl);

      wsRef.current.onopen = () => {
        console.log('WebSocket连接已建立');
      };

      wsRef.current.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          // 可以添加进度更新处理逻辑
        } catch (error) {
          console.error('解析WebSocket消息失败:', error);
        }
      };

      wsRef.current.onclose = () => {
        console.log('WebSocket连接已关闭');
        // 3秒后尝试重连
        setTimeout(connectWebSocket, 3000);
      };

      wsRef.current.onerror = (error) => {
        console.error('WebSocket错误:', error);
      };
    } catch (error) {
      console.error('WebSocket连接失败:', error);
    }
  };

  // 向服务器请求获取文件
  // 向服务器请求获取文件
const fetchFiles = async () => {
  try {
    const response = await fetch(`${SERVER_URL}/files`);
    const data = await response.json();

    setFiles(data.files || []);
  } catch (error) {
    console.error("获取文件失败:", error);
    message.error('获取文件列表失败');
  }
};

  // 从文件选择器选择文件后立即上传到服务器
  const handleFileSelect = async (event) => {
    const selectedFiles = Array.from(event.target.files);
    if (selectedFiles.length === 0) return;

    setIsUploading(true);
    const formData = new FormData();

    selectedFiles.forEach(file => {
      formData.append('files', file);
    });

    try {
      const response = await fetch(`${SERVER_URL}/files/upload`, {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();

      if (data.files) {
        const successCount = data.files.filter(f => f.status === 'uploaded').length;
        const errorCount = data.files.filter(f => f.status === 'error').length;

        if (successCount > 0) {
          message.success(`成功上传 ${successCount} 个文件`);
          fetchFiles(); // 刷新文件列表
        }

        if (errorCount > 0) {
          message.error(`上传失败 ${errorCount} 个文件`);
        }
      }
    } catch (error) {
      message.error('文件上传失败');
      console.error('文件上传失败:', error);
    } finally {
      setIsUploading(false);
      // 清空input值，允许重复选择同一文件
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // 点击上传按钮，这里实际已在选择文件后自动上传，保留按钮用于触发文件选择
  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  // 删除文件处理函数
  const handleDeleteFile = async (fileId) => {
    try {
      const response = await fetch(`${SERVER_URL}/files/${fileId}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        message.success('文件已删除');
        // 更新文件列表
        setFiles(prev => prev.filter(file => file.file_id !== fileId));
      } else {
        const error = await response.json();
        message.error(`删除失败: ${error.message || '未知错误'}`);
        console.error('删除失败:', error);
      }
    } catch (error) {
      message.error('删除文件时发生错误');
      console.error('删除文件网络错误:', error);
    }
  };

  // 格式化文件大小
  const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  // 格式化时间
const formatDate = (dateString) => {
  const date = new Date(dateString);
  // 转换为北京时间（UTC+8）
  const beijingTime = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return beijingTime.toLocaleString('zh-CN', { hour12: false });
};

  // 在DocumentManager组件中添加事件处理函数
const handleProceedAndDelete = async () => {
  // 切换到结果展示页
  setCurrent(1);

  // 逐个删除所有文件
  for (const file of files) {
    try {
      await fetch(`${SERVER_URL}/files/${file.file_id}`, {
        method: 'DELETE',
      });
    } catch (error) {
      console.error(`删除文件 ${file.file_id} 失败:`, error);
    }
  }

  // 清空文件列表
  setFiles([]);
};

  return (
    <div className="min-h-screen relative max-w-7xl mx-auto">
      {/* 文件上传区域 */}
      <div className="bg-white rounded-xl p-6 mb-8">
        <div className="text-2xl font-semibold text-gray-900 mb-4">上传文件</div>
        <div
          className={`border-3 border-dashed rounded-xl p-2 text-center transition-all duration-300 cursor-pointer hover:border-blue-400 hover:bg-gray-50`}
          onClick={handleUploadClick}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={handleFileSelect}
            className="hidden"
            accept=".txt,.pdf,.docx,.md"
          />
          <p className="text-gray-500 mb-4">
            点击上传文件
            <br />
            支持DOCX、PDF、TXT、MD等格式
          </p>
        </div>
      </div>

      {/* 文件列表区 */}
      <div className="bg-white rounded-xl p-6">
        <div className="flex justify-between items-center mb-6">
          <div className="text-2xl font-semibold text-gray-900">文件列表</div>
          <div className="flex space-x-3">
            <button
              onClick={handleSubmitToApiuse}
              disabled={files.length === 0 || isProcessing}
              className={`border-0 px-6 py-2 text-sm font-medium rounded-lg transition-all ${
                files.length === 0 || isProcessing
                  ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                  : 'bg-green-600 hover:bg-green-700 text-white shadow-lg hover:shadow-xl'
              }`}
            >
              {isProcessing ? '处理中...' : '提交处理'}
            </button>
          </div>
        </div>

        {files.length === 0 ? (
          <div className="text-center py-12">
            <div className="text-4xl text-gray-300 mb-4">📄</div>
            <p className="text-gray-500">暂无文件，请选择文件上传</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full table-fixed">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="w-[300px] text-left py-3 px-4 font-semibold text-gray-700">文件名</th>
                  <th className="w-[100px] text-left py-3 px-4 font-semibold text-gray-700">文件大小</th>
                  <th className="w-[100px] text-left py-3 px-4 font-semibold text-gray-700">上传时间</th>
                  <th className="w-[70px] text-left py-3 px-4 font-semibold text-gray-700">文件操作</th>
                </tr>
              </thead>
              <tbody>
                {files.map((fileWrapper) => (
                  <tr key={fileWrapper.file_id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                    <td className="py-3 px-4 break-word">
                      <div className="flex items-center space-x-3">
                        <span className="font-medium text-gray-900">{fileWrapper.filename}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-gray-600">{formatFileSize(fileWrapper.file_size)}</td>
                    <td className="py-3 px-4 text-gray-600">{formatDate(fileWrapper.upload_time)}</td>
                    <td className="py-3 px-4">
                      <button
                        onClick={() => handleDeleteFile(fileWrapper.file_id)}
                        className="w-16 h-8 px-1.5 text-red-600 hover:text-red-800 font-medium text-sm transition-colors rounded-sm"
                      >
                        删除
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default ClickableSteps;
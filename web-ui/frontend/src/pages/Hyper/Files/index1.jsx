import React, { useState, useEffect, useRef } from 'react';
import { Steps } from 'antd';
import './index.css'; // 引入自定义样式

// 服务器URL配置
import { SERVER_URL } from '../../../utils/index';

const ClickableSteps = () => {
  const [current, setCurrent] = useState(0);

  return (
    <div>
      <Steps current={current} onChange={setCurrent} style={{ maxWidth: 300, margin: '20px auto' }}>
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
      {
        id: 2,
        filename: 'file2.txt',
        qa_pair: '问：JavaScript 是什么？\n答：JavaScript 是一种广泛使用的脚本语言，主要用于 Web 开发。',
        evaluations: [
          {
            model: '模型A',
            relevance: 9,
            completeness: 9,
            accuracy: 10,
            rationality: 9,
            objectivity: 9,
            avg_rating: 9.3,
          },
          {
            model: '模型B',
            relevance: 8,
            completeness: 8,
            accuracy: 9,
            rationality: 8,
            objectivity: 8,
            avg_rating: 8.2,
          },
          {
            model: '模型C',
            relevance: 10,
            completeness: 9,
            accuracy: 10,
            rationality: 10,
            objectivity: 10,
            avg_rating: 9.8,
          },
        ],
      },
      // 添加更多数据
      {
        id: 3,
        filename: 'file3.txt',
        qa_pair: '问：Vue.js 是什么？\n答：Vue.js 是一款渐进式 JavaScript 框架，用于构建用户界面。',
        evaluations: [
          {
            model: '模型A',
            relevance: 8.5,
            completeness: 8.5,
            accuracy: 9,
            rationality: 7.5,
            objectivity: 8,
            avg_rating: 8.3,
          },
          {
            model: '模型B',
            relevance: 7.8,
            completeness: 8.2,
            accuracy: 8.7,
            rationality: 7.2,
            objectivity: 8.3,
            avg_rating: 8.0,
          },
          {
            model: '模型C',
            relevance: 9,
            completeness: 9.5,
            accuracy: 9.5,
            rationality: 9,
            objectivity: 9,
            avg_rating: 9.4,
          },
        ],
      },
      {
        id: 4,
        filename: 'file4.txt',
        qa_pair: '问：CSS 是什么？\n答：CSS 是层叠样式表，用于控制 HTML 页面外观的样式。',
        evaluations: [
          {
            model: '模型A',
            relevance: 8.2,
            completeness: 8.9,
            accuracy: 9.1,
            rationality: 8.3,
            objectivity: 8.7,
            avg_rating: 8.6,
          },
          {
            model: '模型B',
            relevance: 7.5,
            completeness: 7.8,
            accuracy: 8.0,
            rationality: 7.2,
            objectivity: 7.6,
            avg_rating: 7.6,
          },
          {
            model: '模型C',
            relevance: 9.2,
            completeness: 9.6,
            accuracy: 9.8,
            rationality: 9.1,
            objectivity: 9.4,
            avg_rating: 9.4,
          },
        ],
      },
      {
        id: 5,
        filename: 'file5.txt',
        qa_pair: '问：什么是深度学习？\n答：深度学习是机器学习的一种方法，基于神经网络进行建模。',
        evaluations: [
          {
            model: '模型A',
            relevance: 7.9,
            completeness: 8.3,
            accuracy: 8.5,
            rationality: 7.7,
            objectivity: 8.1,
            avg_rating: 8.1,
          },
          {
            model: '模型B',
            relevance: 7.6,
            completeness: 7.9,
            accuracy: 8.1,
            rationality: 7.3,
            objectivity: 7.9,
            avg_rating: 7.8,
          },
          {
            model: '模型C',
            relevance: 8.9,
            completeness: 9.1,
            accuracy: 9.3,
            rationality: 8.8,
            objectivity: 9,
            avg_rating: 9.0,
          },
        ],
      },
      {
  id: 6,
  filename: 'file6.txt',
  qa_pair: '问：什么是机器学习？\n答：机器学习是人工智能的一个分支，通过算法让计算机从数据中学习并做出决策。',
  evaluations: [
    {
      model: '模型A',
      relevance: 8.0,
      completeness: 8.5,
      accuracy: 8.7,
      rationality: 8.3,
      objectivity: 8.2,
      avg_rating: 8.34,
    },
    {
      model: '模型B',
      relevance: 7.7,
      completeness: 8.0,
      accuracy: 8.3,
      rationality: 7.5,
      objectivity: 7.8,
      avg_rating: 7.82,
    },
    {
      model: '模型C',
      relevance: 8.9,
      completeness: 9.2,
      accuracy: 9.3,
      rationality: 8.8,
      objectivity: 9.0,
      avg_rating: 9.04,
    },
  ],
},
{
  id: 7,
  filename: 'file7.txt',
  qa_pair: '问：什么是自然语言处理（NLP）？\n答：自然语言处理是计算机科学的一个分支，致力于使计算机能够理解、处理和生成自然语言。',
  evaluations: [
    {
      model: '模型A',
      relevance: 8.3,
      completeness: 8.4,
      accuracy: 8.5,
      rationality: 8.1,
      objectivity: 8.2,
      avg_rating: 8.3,
    },
    {
      model: '模型B',
      relevance: 7.9,
      completeness: 8.1,
      accuracy: 8.0,
      rationality: 7.8,
      objectivity: 7.9,
      avg_rating: 7.94,
    },
    {
      model: '模型C',
      relevance: 9.0,
      completeness: 9.3,
      accuracy: 9.5,
      rationality: 9.1,
      objectivity: 9.2,
      avg_rating: 9.22,
    },
  ],
},
{
  id: 8,
  filename: 'file8.txt',
  qa_pair: '问：什么是卷积神经网络（CNN）？\n答：卷积神经网络是一类深度学习算法，特别适用于处理图像和视频。',
  evaluations: [
    {
      model: '模型A',
      relevance: 8.5,
      completeness: 8.8,
      accuracy: 9.0,
      rationality: 8.4,
      objectivity: 8.6,
      avg_rating: 8.66,
    },
    {
      model: '模型B',
      relevance: 8.0,
      completeness: 8.2,
      accuracy: 8.4,
      rationality: 7.9,
      objectivity: 8.1,
      avg_rating: 8.12,
    },
    {
      model: '模型C',
      relevance: 9.2,
      completeness: 9.5,
      accuracy: 9.7,
      rationality: 9.0,
      objectivity: 9.4,
      avg_rating: 9.36,
    },
  ],
},
{
  id: 9,
  filename: 'file9.txt',
  qa_pair: '问：什么是推荐系统？\n答：推荐系统通过分析用户的行为、偏好等数据，向用户推荐个性化的内容或商品。',
  evaluations: [
    {
      model: '模型A',
      relevance: 8.2,
      completeness: 8.6,
      accuracy: 8.4,
      rationality: 8.1,
      objectivity: 8.2,
      avg_rating: 8.34,
    },
    {
      model: '模型B',
      relevance: 7.8,
      completeness: 8.0,
      accuracy: 7.9,
      rationality: 7.5,
      objectivity: 7.7,
      avg_rating: 7.78,
    },
    {
      model: '模型C',
      relevance: 9.0,
      completeness: 9.2,
      accuracy: 9.4,
      rationality: 9.0,
      objectivity: 9.1,
      avg_rating: 9.14,
    },
  ],
},
{
  id: 10,
  filename: 'file10.txt',
  qa_pair: '问：什么是生成对抗网络（GAN）？\n答：生成对抗网络是一种深度学习模型，包含两个对抗的神经网络，一个生成器和一个判别器。',
  evaluations: [
    {
      model: '模型A',
      relevance: 8.3,
      completeness: 8.5,
      accuracy: 8.6,
      rationality: 8.2,
      objectivity: 8.3,
      avg_rating: 8.38,
    },
    {
      model: '模型B',
      relevance: 7.9,
      completeness: 8.0,
      accuracy: 8.1,
      rationality: 7.7,
      objectivity: 7.9,
      avg_rating: 7.92,
    },
    {
      model: '模型C',
      relevance: 9.1,
      completeness: 9.4,
      accuracy: 9.6,
      rationality: 9.0,
      objectivity: 9.2,
      avg_rating: 9.28,
    },
  ],
},
    ];
    setData(fetchedData);
  };

  useEffect(() => {
    fetchData();
  }, []);

  const formatNumber = (num) => Number(num).toFixed(2);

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
  const fileInputRef = useRef(null);

  // 从文件选择器选择文件，追加到原文件列表
  const handleFileSelect = (event) => {
    const newFiles = Array.from(event.target.files).map((file) => ({
      file, // 保留原始 File 对象
      upload_time: new Date().toISOString(),
      file_id: Math.random().toString(36).substring(2),
    }));
    setFiles((prevFiles) => [...prevFiles, ...newFiles]);
  };

  // TODO: 点击按钮上传文件到服务器
  const handleUpload = () => {
    // 上传逻辑

    // 切换界面
    setCurrent(1);
  };

  // 删除文件
  const handleDeleteFile = (fileId) => {
    setFiles((prev) => prev.filter((f) => f.file_id !== fileId));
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
    return new Date(dateString).toLocaleString('zh-CN');
  };

  return (
    <div className="min-h-screen relative max-w-7xl mx-auto">
      {/* 文件上传区域 */}
      <div className="bg-white rounded-xl p-6 mb-8">
        <div className="text-2xl font-semibold text-gray-900 mb-4">上传文件</div>
        <div
          className={`border-3 border-dashed rounded-xl p-2 text-center transition-all duration-300`}
          onClick={() => fileInputRef.current?.click()}
        >
          {/* TODO：扩展上传文件类型 */}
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
              onClick={handleUpload}
              disabled={files.length === 0}
              className={`border-0 px-6 py-2 text-sm font-medium rounded-lg transition-all ${
                files.length === 0
                  ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                  : 'bg-green-500 hover:bg-green-600 text-white shadow-lg hover:shadow-xl'
              }`}
            >
              上传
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
                {files.map((fileWrapper, index) => (
                  <tr key={fileWrapper.file_id || index} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                    <td className="py-3 px-4 break-word">
                      <div className="flex items-center space-x-3">
                        <span className="font-medium text-gray-900">{fileWrapper.file.name}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-gray-600">{formatFileSize(fileWrapper.file.size)}</td>
                    <td className="py-3 px-4 text-gray-600">{formatDate(fileWrapper.upload_time)}</td>
                    <td className="py-3 px-4">
                      <button
                        onClick={() => handleDeleteFile(fileWrapper.file_id)}
                        className="text-red-600 hover:text-red-800 font-medium text-sm transition-colors"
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

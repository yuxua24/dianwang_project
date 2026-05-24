import React, { useState, useEffect, useRef } from 'react';
import { Steps, message } from 'antd';

// 服务器URL配置
import { SERVER_URL } from '../../../utils/index';

// apiuse API配置 - 支持Docker容器
const APIUSE_SERVER_URL = import.meta.env.VITE_APIUSE_SERVER_URL || 'http://localhost:12000';

const ClickableSteps = () => {
  const [current, setCurrent] = useState(0);
  const [qaResults, setQAResults] = useState([]);
  const [files, setFiles] = useState([]);

  return (
    <div>
      <Steps current={current} onChange={setCurrent} style={{ maxWidth: 300, margin: '20px auto', borderRadius: 8, padding: '10px' }}>
        <Steps.Step title="文件上传" />
        <Steps.Step title="结果展示" />
      </Steps>
      <div className="min-h-screen">
        {current === 0 ? 
          <DocumentManager setCurrent={setCurrent} setQAResults={setQAResults} files={files} setFiles={setFiles}/> : 
          <ResultShow setCurrent={setCurrent} qaResults={qaResults} files={files}/>
        }
      </div>
    </div>
  );
};

// 页面二：结果展示
const ResultShow = ({ setCurrent, qaResults, files }) => {
  const [resultsData, setResultsData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [currentResultFiles, setCurrentResultFiles] = useState([]);
  const [hasEvaluatedResults, setHasEvaluatedResults] = useState(false); // 标记是否有评估结果

  // 从API获取结果文件
  const fetchResultsFromAPI = async (force = false) => {
    // 检查是否有文件，如果没有文件则不从后端获取数据
    if (!files || files.length === 0) {
      setLoading(false);
      return;
    }
    
    setLoading(true);
    try {
      // 列出所有输出文件
      const listResponse = await fetch(`${APIUSE_SERVER_URL}/list-files`);
      const listData = await listResponse.json();
      
      if (listData.outputs && listData.outputs.length > 0) {
        // 过滤出问答对结果文件（包含_qa_的json文件）
        const qaFiles = listData.outputs.filter(file => 
          file.includes('_qa_') && file.endsWith('.json')
        );
        
        setCurrentResultFiles(qaFiles);

        if (qaResults && qaResults.length > 0 && !force) {
          setResultsData(qaResults);
        } else if (hasEvaluatedResults && !force) {
          // 如果有评估结果且不是强制刷新，则保持当前数据
          return;
        } else {
          // 始终使用列表中的最新文件
          // 修改：下载多个问答对文件并合并展示（按时间降序，最多取前10个）
          let combined = [];
          if (qaFiles.length > 0) {
            // 构造要下载的问答文件列表：根据上传的文件数量返回对应的问答对文件
            const filesToFetch = [];
            
            // 获取当前上传的文件列表
            const currentFiles = files || [];
            
            if (currentFiles.length > 0) {
              // 为每个上传的文件找到对应的最新问答对文件
              for (const uploadedFile of currentFiles) {
                const filePrefix = uploadedFile.filename.split('.')[0]; // 获取文件名前缀（不含扩展名）
                
                // 查找包含该文件前缀的问答对文件
                // 支持多种匹配模式：
                // 1. 直接包含文件名前缀
                // 2. 包含文件名前缀加上下划线
                // 3. 包含文件名前缀加上其他分隔符
                const matchedFiles = qaFiles.filter(qaFile => {
                  const lowerQaFile = qaFile.toLowerCase();
                  const lowerPrefix = filePrefix.toLowerCase();
                  
                  // 直接匹配
                  if (lowerQaFile.includes(lowerPrefix)) {
                    return true;
                  }
                  
                  // 匹配带下划线的模式（如：filename_qa_xxx.json）
                  if (lowerQaFile.includes(`${lowerPrefix}_`)) {
                    return true;
                  }
                  
                  // 匹配带其他分隔符的模式
                  const separators = ['-', '.', '_'];
                  for (const sep of separators) {
                    if (lowerQaFile.includes(`${lowerPrefix}${sep}`)) {
                      return true;
                    }
                  }
                  
                  return false;
                });
                
                if (matchedFiles.length > 0) {
                  // 按时间戳排序，取最新的一个
                  matchedFiles.sort((a, b) => extractTimestamp(b) - extractTimestamp(a));
                  const latestFile = matchedFiles[0];
                  filesToFetch.push(latestFile);
                }
              }
            }
            
            // 如果没有找到任何匹配的文件，则取时间最新的前10个作为备选
            if (filesToFetch.length === 0) {
              qaFiles.sort((a, b) => extractTimestamp(b) - extractTimestamp(a));
              filesToFetch.push(...qaFiles.slice(0, 10));
            }

            for (const f of filesToFetch) {
              try {
                const resp = await fetch(`${APIUSE_SERVER_URL}/download/${f}`);
                const data = await resp.json();
                let formatted = formatQADataFromFileData(data, f);
                combined = combined.concat(formatted);
              } catch (e) {
                console.error('获取文件失败:', f, e);
              }
            }
            if (combined.length > 0) {
              const deduped = dedupeByQuestion(combined);
              setResultsData(deduped);
              return;
            }
          }
          
          // 辅助函数：从文件名中提取时间戳
          function extractTimestamp(filename) {
            // 尝试匹配文件名中的数字时间戳
            const match = filename.match(/(\d{10,13})/);
            return match ? parseInt(match[1]) : 0;
          }
          
          // 否则尝试保底：不获取到任何数据时保持现状
        }
      }
    } catch (error) {
      console.error('获取结果文件失败:', error);
      message.error('获取结果文件失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  // 获取特定文件的内容
  const getFileContent = async (filename) => {
    try {
      const response = await fetch(`${APIUSE_SERVER_URL}/download/${filename}`);
      const data = await response.json();
      
      // 问答对文件格式处理
      if (Array.isArray(data)) {
        const formattedData = data.map((item, index) => ({
          question: item.question || '问题内容',
          answer: item.answer || '答案内容',
          filename: filename.split('_')[2] || '未知文件',
          timestamp: new Date().toLocaleString('zh-CN'),
          score: item.score || (item.average_score ? item.average_score.toFixed(2) : '-'), // 优先使用详细评分
          evaluation: item.evaluation || {}, // 保留完整的评估数据
          average_score: item.average_score // 保留原始平均分数
        }));
        setResultsData(formattedData);
      } else if (data.qa_data && Array.isArray(data.qa_data)) {
        // 处理可能的嵌套数据结构
        const formattedData = data.qa_data.map((item, index) => ({
          question: item.question || '问题内容',
          answer: item.answer || '答案内容',
          filename: filename.split('_')[2] || '未知文件',
          timestamp: new Date().toLocaleString('zh-CN'),
          score: item.score || (item.average_score ? item.average_score.toFixed(2) : '-'), // 优先使用详细评分
          evaluation: item.evaluation || {}, // 保留完整的评估数据
          average_score: item.average_score // 保留原始平均分数
        }));
        setResultsData(formattedData);
      } else if (data.evaluation_results && Array.isArray(data.evaluation_results)) {
        // 直接处理评估结果格式
        const formattedData = data.evaluation_results.map((item, index) => ({
          question: item.question || '问题内容',
          answer: item.answer || '答案内容',
          filename: filename.split('_')[2] || '未知文件',
          timestamp: new Date().toLocaleString('zh-CN'),
          score: item.score || (item.average_score ? item.average_score.toFixed(2) : '-'), // 优先使用详细评分
          evaluation: item.evaluation || {}, // 保留完整的评估数据
          average_score: item.average_score // 保留原始平均分数
        }));
        setResultsData(formattedData);
      } else {
        setResultsData([{ question: '数据格式异常', answer: JSON.stringify(data), filename, timestamp: new Date().toLocaleString('zh-CN'), score: '-', evaluation: {}, average_score: '-' }]);
      }
    } catch (error) {
      console.error('获取文件内容失败:', error);
      message.error('获取文件内容失败');
    }
  };

  // 组件挂载时获取结果
  useEffect(() => {
    // 尝试从localStorage恢复评估结果
    try {
      const savedResults = localStorage.getItem('evaluated_qa_results');
      const savedHasEvaluated = localStorage.getItem('has_evaluated_results');
      
      if (savedResults && savedHasEvaluated === 'true') {
        const parsedResults = JSON.parse(savedResults);
        setResultsData(parsedResults);
        setHasEvaluatedResults(true);
      } else {
        fetchResultsFromAPI(false);
      }
    } catch (error) {
      console.error('恢复评估结果失败:', error);
      fetchResultsFromAPI(false);
    }
  }, []);

  // 如果从父组件传入了qaResults，优先使用它
  useEffect(() => {
    if (qaResults && qaResults.length > 0) {
      const formattedData = qaResults.map(item => ({
        ...item,
        score: item.score || '-' // 确保评分数据存在
      }));
      setResultsData(formattedData);
    }
  }, [qaResults]);

  // 已移除刷新按钮，保留方法用于评估完成后自动刷新
  const handleRefresh = () => {
    // 检查是否有文件，如果没有文件则不清除缓存也不刷新
    if (!files || files.length === 0) {
      return;
    }
    
    setHasEvaluatedResults(false); // 重置评估标记
    // 清除localStorage中的评估结果
    try {
      localStorage.removeItem('evaluated_qa_results');
      localStorage.removeItem('has_evaluated_results');
    } catch (error) {
      console.error('清除评估结果失败:', error);
    }
    fetchResultsFromAPI(true);
  };

  // 格式化不同文件数据为统一结构
  const formatQADataFromFileData = (fileData, filename) => {
    const fileShort = (filename || '').split('_')[2] || filename || '未知文件';
    if (Array.isArray(fileData)) {
      return fileData.map(item => ({
        question: item.question || '问题内容',
        answer: item.answer || '答案内容',
        filename: fileShort,
        timestamp: new Date().toLocaleString('zh-CN'),
        score: item.score || (item.average_score ? Number(item.average_score).toFixed(2) : '-'),
        evaluation: item.evaluation || {},
        average_score: item.average_score
      }));
    }
    if (fileData?.qa_data && Array.isArray(fileData.qa_data)) {
      return fileData.qa_data.map(item => ({
        question: item.question || '问题内容',
        answer: item.answer || '答案内容',
        filename: fileShort,
        timestamp: new Date().toLocaleString('zh-CN'),
        score: item.score || (item.average_score ? Number(item.average_score).toFixed(2) : '-'),
        evaluation: item.evaluation || {},
        average_score: item.average_score
      }));
    }
    if (fileData?.results && Array.isArray(fileData.results)) {
      return fileData.results.map(item => ({
        question: item.question || '问题内容',
        answer: item.answer || '答案内容',
        filename: fileShort,
        timestamp: new Date().toLocaleString('zh-CN'),
        score: item.score || (item.average_score ? Number(item.average_score).toFixed(2) : '-'),
        evaluation: item.evaluation || {},
        average_score: item.average_score
      }));
    }
    if (fileData?.filtered_results && Array.isArray(fileData.filtered_results)) {
      return fileData.filtered_results.map(item => ({
        question: item.question || '问题内容',
        answer: item.answer || '答案内容',
        filename: fileShort,
        timestamp: new Date().toLocaleString('zh-CN'),
        score: item.score || (item.average_score ? Number(item.average_score).toFixed(2) : '-'),
        evaluation: item.evaluation || {},
        average_score: item.average_score
      }));
    }
    if (fileData?.evaluation_results && Array.isArray(fileData.evaluation_results)) {
      return fileData.evaluation_results.map(item => ({
        question: item.question || '问题内容',
        answer: item.answer || '答案内容',
        filename: fileShort,
        timestamp: new Date().toLocaleString('zh-CN'),
        score: item.score || (item.average_score ? Number(item.average_score).toFixed(2) : '-'),
        evaluation: item.evaluation || {},
        average_score: item.average_score
      }));
    }
    return [];
  };

  // 根据问题去重：相同问题仅展示一次（保留首次出现）
  const dedupeByQuestion = (items) => {
    if (!Array.isArray(items)) return [];
    const seen = new Set();
    const result = [];
    for (const it of items) {
      const key = (it?.question || '').trim();
      if (!key) continue;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(it);
    }
    return result;
  };



  // 从结果页触发问答对评估
  const handleEvaluateCurrentResults = async () => {
    if (resultsData.length === 0) {
      message.warning('暂无问答对数据可评估');
      return;
    }

    setLoading(true);
    try {
      // 显示评估中通知
      const evaluationNotification = message.loading('正在评估问答对质量...', 0);
      
      // 创建FormData并添加问答对JSON文件
      const evaluationFormData = new FormData();
      const qaData = resultsData.map(item => ({
        question: item.question,
        answer: item.answer
      }));
      const qaJsonString = JSON.stringify(qaData);
      const qaJsonBlob = new Blob([qaJsonString], { type: 'application/json' });
      const qaJsonFile = new File([qaJsonBlob], `qa_evaluation_${Date.now()}.json`);
      evaluationFormData.append('qa_file', qaJsonFile);
      evaluationFormData.append('use_local_models', 'true'); // 使用本地模型进行评估
      
      // 可选：启用阈值过滤
      evaluationFormData.append('filter_by_threshold', 'false');
      evaluationFormData.append('score_threshold', '0.7');

      const evaluationResponse = await fetch(`${APIUSE_SERVER_URL}/evaluate-qa-local`, {
        method: 'POST',
        body: evaluationFormData,
        timeout: 300000, // 5分钟超时
      });
      
      evaluationNotification(); // 关闭评估中通知
      
      if (evaluationResponse.ok) {
        // 以文本读取原始响应，便于调试
        const rawText = await evaluationResponse.text();
        console.debug('evaluate-qa-local 原始响应前200字符:', (rawText || '').slice(0, 200));
        let evaluationData;
        try {
          evaluationData = rawText ? JSON.parse(rawText) : {};
        } catch (parseErr) {
          console.warn('evaluate-qa-local 响应非JSON，无法解析:', parseErr);
          message.warning('评估API返回非JSON内容，请查看控制台原始响应');
          return;
        }

        // 检查语法检查工具是否加载失败
        if (evaluationData?.grammar_tool_status === 'failed') {
          message.warning('语法检查工具加载失败，将使用简化的流畅度评估（仅基于困惑度）');
        }

        // 兼容多种返回结构：filtered_results、results、evaluation_results、顶层数组
        // 根据API文档，evaluate-qa-local返回的结果在results字段中
        let candidate = evaluationData?.results || evaluationData?.filtered_results || evaluationData?.evaluation_results || (Array.isArray(evaluationData) ? evaluationData : undefined);
        


        // 若仅返回结果文件路径，则下载再解析
        if (!candidate && evaluationData?.results_file) {
          try {
            const resultsFilename = (evaluationData.results_file.split('/').pop()) || '';
            if (resultsFilename) {
              const fileResp = await fetch(`${APIUSE_SERVER_URL}/download/${resultsFilename}`);
              const fileJson = await fileResp.json();
              candidate = fileJson?.results || fileJson?.filtered_results || (Array.isArray(fileJson) ? fileJson : undefined);
            }
          } catch (e) {
            console.warn('下载或解析 results_file 失败:', e);
          }
        }

        if (Array.isArray(candidate)) {
          
          // 改进合并逻辑：优先使用问题+答案匹配，然后按索引匹配
          const byKey = new Map();
          candidate.forEach((r) => {
            const key = `${r.question || ''}|||${r.answer || ''}`;
            byKey.set(key, r);
          });

          const merged = resultsData.map((orig, index) => {
            const key = `${orig.question || ''}|||${orig.answer || ''}`;
            const keyed = byKey.get(key);
            const idxResult = candidate[index];
            const picked = keyed || idxResult;
            

            
            if (picked && picked.evaluation) {
              const updated = {
                ...orig,
                evaluation: picked.evaluation,
                average_score: picked.average_score,
                score: typeof picked.average_score === 'number' ? picked.average_score.toFixed(2) : (picked.average_score || orig.score)
              };
              return updated;
            } else if (picked) {
              // 如果没有evaluation字段，但有其他评分字段，尝试构造evaluation对象
              const constructedEvaluation = {};
              let hasEvaluationData = false;
              
              // 检查是否有直接的评分字段
              const scoreFields = ['relevance', 'coverage', 'overlap', 'accuracy', 'fluency'];
              for (const field of scoreFields) {
                if (picked[field] !== undefined) {
                  constructedEvaluation[field] = { score: picked[field] };
                  hasEvaluationData = true;
                }
              }
              
              if (hasEvaluationData) {
                const updated = {
                  ...orig,
                  evaluation: constructedEvaluation,
                  average_score: picked.average_score || picked.score,
                  score: typeof picked.average_score === 'number' ? picked.average_score.toFixed(2) : (picked.average_score || picked.score || orig.score)
                };
                return updated;
              }
            }
            return orig;
          });

          setResultsData(merged);
          setHasEvaluatedResults(true); // 标记已有评估结果
          
          // 保存评估结果到localStorage
          try {
            localStorage.setItem('evaluated_qa_results', JSON.stringify(merged));
            localStorage.setItem('has_evaluated_results', 'true');
          } catch (error) {
            console.error('保存评估结果失败:', error);
          }
          

          
          message.success('问答对评估完成');
        } else {
          console.warn('评估API返回结构无法识别，返回键：', Object.keys(evaluationData || {}));
          console.warn('评估API返回体片段：', JSON.stringify(evaluationData).slice(0, 200));
          message.warning('评估API返回的数据格式异常');
        }
              } else {
          message.warning('问答对评估失败');
          // 评估失败时清除标记
          setHasEvaluatedResults(false);
          try {
            localStorage.removeItem('evaluated_qa_results');
            localStorage.removeItem('has_evaluated_results');
          } catch (error) {
            console.error('清除评估结果失败:', error);
          }
        }
    } catch (error) {
      console.error('评估问答对失败:', error);
      message.error('评估问答对时发生错误');
      // 评估失败时清除标记
      setHasEvaluatedResults(false);
      try {
        localStorage.removeItem('evaluated_qa_results');
        localStorage.removeItem('has_evaluated_results');
      } catch (error) {
        console.error('清除评估结果失败:', error);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative max-w-7xl mx-auto">
      {/* 结果展示区 */}
      <div className="bg-[#D7ECEB] rounded-xl p-6">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
          <div className="text-2xl font-semibold text-[#34B4AC]">问答对结果</div>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={handleEvaluateCurrentResults}
              disabled={loading}
              className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700"
            >
              {loading ? '评估中...' : '评估问答对'}
            </button>
            <button
              onClick={handleRefresh}
              disabled={loading}
              className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
            >
              {loading ? '刷新中...' : '刷新结果'}
            </button>
            <button
              onClick={() => setCurrent(0)}
              disabled={loading}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              返回上传
            </button>
          </div>
        </div>

        {resultsData.length === 0 && !loading ? (
          <div className="text-center py-12">
            <div className="text-4xl text-gray-300 mb-4">📄</div>
            <p className="text-gray-500">暂无问答对结果</p>
          </div>
        ) : loading ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#34B4AC] mx-auto mb-4"></div>
            <p className="text-gray-500">正在加载结果文件...</p>
          </div>
        ) : (
          <div className="relative">
            <div className="max-h-[650px] overflow-y-auto">
              <table className="w-full table-fixed">
                <thead>
                  <tr className="border-b border-[#00A096]">
                    <th className="w-[40%] text-left py-3 px-4 font-semibold text-[#34B4AC] sticky left-0 bg-[#D7ECEB] z-10">问答对</th>
                    <th className="w-[100px] text-center py-3 px-4 font-semibold text-[#34B4AC] sticky left-[40%] bg-[#D7ECEB] z-10">相关度</th>
                    <th className="w-[100px] text-center py-3 px-4 font-semibold text-[#34B4AC] sticky left-[calc(40%+100px)] bg-[#D7ECEB] z-10">覆盖率</th>
                    <th className="w-[100px] text-center py-3 px-4 font-semibold text-[#34B4AC] sticky left-[calc(40%+200px)] bg-[#D7ECEB] z-10">重叠度</th>
                    <th className="w-[100px] text-center py-3 px-4 font-semibold text-[#34B4AC] sticky left-[calc(40%+300px)] bg-[#D7ECEB] z-10">准确度</th>
                    <th className="w-[100px] text-center py-3 px-4 font-semibold text-[#34B4AC] sticky left-[calc(40%+400px)] bg-[#D7ECEB] z-10">流畅度</th>
                    <th className="w-[100px] text-center py-3 px-4 font-semibold text-[#34B4AC] sticky left-[calc(40%+500px)] bg-[#D7ECEB] z-10">平均评分</th>
                  </tr>
                </thead>
                <tbody>
                  {resultsData.map((qaItem, index) => {
                    // 解构评估数据
                    const { evaluation = {}, average_score = '-' } = qaItem;
                    const { relevance = { score: '-' }, coverage = { score: '-' }, overlap = { score: '-' }, accuracy = { score: '-' }, fluency = { score: '-' } } = evaluation;
                    
                    // 获取各项评分值
                    const relevanceScore = typeof relevance === 'object' ? relevance.score : relevance;
                    const coverageScore = typeof coverage === 'object' ? coverage.score : coverage;
                    const overlapScore = typeof overlap === 'object' ? overlap.score : overlap;
                    const accuracyScore = typeof accuracy === 'object' ? accuracy.score : accuracy;
                    const fluencyScore = typeof fluency === 'object' ? fluency.score : fluency;
                    

                    
                    return (
                      <tr
                        key={index}
                        style={{
                          backgroundColor: '#D7ECEB',
                        }}
                      >
                        <td className="border-b px-4 py-3 align-top sticky left-0 bg-[#D7ECEB] z-10">
                          <div className="space-y-2">
                            <div className="text-sm font-semibold text-[#34B4AC]">Q: {qaItem.question}</div>
                            <div className="text-sm text-gray-700 bg-white p-2 rounded border">
                              A: {qaItem.answer}
                            </div>
                          </div>
                        </td>
                        <td className="border-b px-4 py-3 text-center bg-[#A0D8D3] text-white sticky left-[40%] z-10">
                          {typeof relevanceScore === 'number' ? relevanceScore.toFixed(2) : relevanceScore}
                        </td>
                        <td className="border-b px-4 py-3 text-center bg-[#8DD4D1] text-white sticky left-[calc(40%+100px)] z-10">
                          {typeof coverageScore === 'number' ? coverageScore.toFixed(2) : coverageScore}
                        </td>
                        <td className="border-b px-4 py-3 text-center bg-[#6BCBC0] text-white sticky left-[calc(40%+200px)] z-10">
                          {typeof overlapScore === 'number' ? overlapScore.toFixed(2) : overlapScore}
                        </td>
                        <td className="border-b px-4 py-3 text-center bg-[#5BBEB7] text-white sticky left-[calc(40%+300px)] z-10">
                          {typeof accuracyScore === 'number' ? accuracyScore.toFixed(2) : accuracyScore}
                        </td>
                        <td className="border-b px-4 py-3 text-center bg-[#34B4AC] text-white sticky left-[calc(40%+400px)] z-10">
                          {typeof fluencyScore === 'number' ? fluencyScore.toFixed(2) : fluencyScore}
                        </td>
                        <td className="border-b px-4 py-3 text-center bg-[#08A496] text-white font-medium sticky left-[calc(40%+500px)] z-10">
                          {typeof average_score === 'number' ? average_score.toFixed(2) : (qaItem.score || '-')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// 页面一：文件上传
const DocumentManager = ({ setCurrent, setQAResults, files, setFiles }) => {
  const [isUploading, setIsUploading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState({});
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

  // 下载文件函数，改进版
  const downloadFile = async (file) => {
    try {
      setDownloadProgress(prev => ({ ...prev, [file.file_id]: 'downloading' }));
      console.log(`尝试下载文件: ${file.filename}, ID: ${file.file_id}`);
      
      // 添加超时设置
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 60000); // 60秒超时
      
      // 添加下载进度监听
      const response = await fetch(`${SERVER_URL}/files/${file.file_id}/download`, {
        signal: controller.signal,
        headers: {
          'Accept': 'text/plain, application/octet-stream'
        }
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        const errorText = await response.text().catch(() => '无法获取错误详情');
        console.error(`文件下载失败: ${file.filename}, 状态: ${response.status}, 错误: ${errorText}`);
        throw new Error(`无法下载文件 ${file.filename}: HTTP ${response.status} - ${errorText}`);
      }
      
      // 读取文件内容，尝试多种编码
      let fileContent = '';
      try {
        // 先尝试使用标准的text()方法
        fileContent = await response.text();
        console.log(`文件内容以UTF-8解码成功: ${file.filename}`);
      } catch (textError) {
        console.error(`以文本形式读取文件失败，尝试以二进制读取:`, textError);
        // 回退到二进制读取并尝试多种编码
        const fileBlob = await response.blob();
        
        // 获取ArrayBuffer用于解码
        const buffer = await fileBlob.arrayBuffer();
        
        // 尝试多种编码进行解码
        const encodings = ['utf-8', 'gbk', 'big5', 'iso-8859-1'];
        let encodingSuccess = false;
        
        for (const encoding of encodings) {
          try {
            const decoder = new TextDecoder(encoding, { fatal: false });
            fileContent = decoder.decode(buffer);
            encodingSuccess = true;
            break;
          } catch (decoderError) {
            console.error(`${encoding}解码失败:`, decoderError);
          }
        }
        
        // 如果所有编码都失败，使用默认解码
        if (!encodingSuccess) {
          const decoderDefault = new TextDecoder('utf-8', { fatal: false });
          fileContent = decoderDefault.decode(buffer);
        }
      }
      
      // 验证文件内容是否有效
      if (!fileContent.trim()) {
        throw new Error(`文件内容为空: ${file.filename}`);
      }
      
      setDownloadProgress(prev => ({ ...prev, [file.file_id]: 'success' }));
      return fileContent;
      
    } catch (fileError) {
      setDownloadProgress(prev => ({ ...prev, [file.file_id]: 'error' }));
      console.error(`处理文件 ${file.filename} 时出错:`, fileError);
      
      // 错误信息分级处理
      if (fileError.name === 'AbortError') {
        throw new Error(`文件 ${file.filename} 下载超时`);
      } else if (fileError.message.includes('Failed to fetch')) {
        throw new Error(`文件 ${file.filename} 网络连接失败`);
      } else {
        throw new Error(`文件 ${file.filename}: ${fileError.message}`);
      }
    }
  };

  // 提交给apiuse处理
  const handleSubmitToApiuse = async () => {
    if (files.length === 0) {
      message.warning('请先上传文件');
      return;
    }

    setIsProcessing(true);
    setDownloadProgress({}); // 重置下载进度
    message.loading('正在处理文件，请稍候...', 0);

    try {
      // 首先检查apiuse服务器是否可用
      const healthCheck = await fetch(`${APIUSE_SERVER_URL}/health`, {
        method: 'GET',
      }).catch(() => null);

      if (!healthCheck || !healthCheck.ok) {
        throw new Error('apiuse服务器未启动或无法连接，请确保服务器运行在端口12000');
      }

      // 调用apiuse的批量文本处理API
      const formData = new FormData();
      let processedFiles = 0;
      let successFiles = 0;
      
      // 显示处理进度通知
      const progressNotification = message.loading(`正在处理 ${files.length} 个文件`, 0);
      
      // 为每个文件创建文件对象并添加到FormData
      for (const file of files) {
        try {
          // 使用改进的文件下载函数
          const fileContent = await downloadFile(file);
          
          // 创建新的UTF-8编码的Blob
          const utf8Blob = new Blob([fileContent], { type: 'text/plain;charset=utf-8' });
          // 创建新的File对象，明确指定编码为utf-8
          const fileObj = new File([utf8Blob], file.filename, { type: 'text/plain;charset=utf-8' });
          formData.append('files', fileObj);
          successFiles++;
          
          message.success(`文件 ${file.filename} 处理成功`);
          
        } catch (fileError) {
          console.error(`处理文件 ${file.filename} 时出错:`, fileError);
          message.warning(`跳过文件 ${file.filename}: ${fileError.message}`);
        } finally {
          processedFiles++;
          // 更新进度通知
          progressNotification(); // 关闭之前的通知
          if (processedFiles < files.length) {
            message.loading(`正在处理文件 (${processedFiles}/${files.length})`, 0);
          }
        }
      }

      // 检查是否有文件可以处理
      if (formData.getAll('files').length === 0) {
        // 如果没有成功下载的文件，尝试使用文件信息直接处理
        progressNotification(); // 关闭进度通知
        message.destroy();
        message.warning('无法下载任何文件内容，尝试使用文件信息模式');
        
        // 创建一个包含文件信息和必需text字段的JSON数据
        const fileInfoData = {
          text: `处理文件: ${files.map(f => f.filename).join(', ')}`,
          files: files.map(file => ({
            filename: file.filename,
            file_id: file.file_id,
            file_size: file.file_size,
            upload_time: file.upload_time
          }))
        };
        
        // 将文件信息作为JSON发送给apiuse
        const jsonResponse = await fetch(`${APIUSE_SERVER_URL}/complete-pipeline`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ...fileInfoData,
            chunk_size: 600,
            qa_per_fact: 2
          }),
        });
        
        if (!jsonResponse.ok) {
          const errorText = await jsonResponse.text();
          throw new Error(`HTTP ${jsonResponse.status}: ${errorText}`);
        }
        
        const data = await jsonResponse.json();
        
        if (data.status === 'success') {
          // 处理返回的问答对数据
          const qaData = [];
          
          if (data.qa_data && Array.isArray(data.qa_data)) {
            data.qa_data.forEach(qa => {
              qaData.push({
                question: qa.question || '问题内容',
                answer: qa.answer || '答案内容',
                filename: files[0]?.filename || '未知文件',
                timestamp: new Date().toLocaleString('zh-CN')
              });
            });
          }
          
          // 如果没有生成问答对，使用模拟数据
          if (qaData.length === 0) {
            qaData.push({
              question: '这是一个示例问题',
              answer: '这是一个示例答案，apiuse服务器已连接但未返回数据',
              filename: files[0]?.filename || '示例文件',
              timestamp: new Date().toLocaleString('zh-CN')
            });
          }
          
          setQAResults(qaData);
          message.destroy();
          message.success(`成功生成 ${qaData.length} 个问答对（使用文件信息模式）`);
          
          // 切换到结果展示页面
          setCurrent(1);
          return;
        } else {
          throw new Error(data.message || '处理失败');
        }
      }

      // 添加必要的处理参数
      formData.append('chunk_size', '600');
      formData.append('qa_per_fact', '2');
      formData.append('save_mode', 'separate');

      // 提交到批量处理API
      message.destroy();
      const processingNotification = message.loading(`正在提交 ${formData.getAll('files').length} 个文件进行问答对生成...`, 0);
      
      const response = await fetch(`${APIUSE_SERVER_URL}/batch-upload-complete-pipeline-with-evaluation`, {
        method: 'POST',
        body: formData,
        timeout: 300000, // 5分钟超时
      });

      processingNotification(); // 关闭处理中通知
      
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`HTTP ${response.status}: ${errorText}`);
      }

      const data = await response.json();

      if (data.status === 'success') {
        // 处理返回的问答对数据
        let qaData = [];
        
        if (data.results && data.results.qa_data && Array.isArray(data.results.qa_data)) {
          qaData = data.results.qa_data.map(qa => {
            // 尝试从每个问答对中找到对应的文件名
            let filename = '未知文件';
            if (files.length === 1) {
              filename = files[0]?.filename || filename;
            } else if (qa.theme) {
              // 尝试通过主题匹配文件名
              const matchedFile = files.find(file => file.filename.toLowerCase().includes(qa.theme.toLowerCase()));
              if (matchedFile) {
                filename = matchedFile.filename;
              }
            }
            
            return {
              question: qa.question || '问题内容',
              answer: qa.answer || '答案内容',
              filename: filename,
              timestamp: new Date().toLocaleString('zh-CN')
            };
          });
        }
        
        // 如果没有生成问答对，使用模拟数据
        if (qaData.length === 0) {
          qaData.push({
            question: '这是一个示例问题',
            answer: '这是一个示例答案，apiuse服务器已连接但未返回数据',
            filename: files[0]?.filename || '示例文件',
            timestamp: new Date().toLocaleString('zh-CN')
          });
        }

        try {
          // 调用评估API获取问答对评估分数
          const evaluationNotification = message.loading('正在评估问答对质量...', 0);
          
          // 创建FormData并添加问答对JSON文件
          const evaluationFormData = new FormData();
          const qaJsonString = JSON.stringify(qaData);
          const qaJsonBlob = new Blob([qaJsonString], { type: 'application/json' });
          const qaJsonFile = new File([qaJsonBlob], `qa_evaluation_${Date.now()}.json`);
          evaluationFormData.append('qa_file', qaJsonFile);
          evaluationFormData.append('use_local_models', 'true'); // 使用本地模型进行评估
          
          // 发送评估请求
          // 可选：启用阈值过滤
          evaluationFormData.append('filter_by_threshold', 'false');
          evaluationFormData.append('score_threshold', '0.7');

          const evaluationResponse = await fetch(`${APIUSE_SERVER_URL}/evaluate-qa-local`, {
            method: 'POST',
            body: evaluationFormData,
            timeout: 300000, // 5分钟超时（注意：原生fetch不支持timeout，可后续改为AbortController）
          });
          
          evaluationNotification(); // 关闭评估中通知
          
          if (evaluationResponse.ok) {
            const evaluationData = await evaluationResponse.json();
            
            // 检查语法检查工具是否加载失败
            if (evaluationData?.grammar_tool_status === 'failed') {
              message.warning('语法检查工具加载失败，将使用简化的流畅度评估（仅基于困惑度）');
            }

            // 优先使用过滤后的结果，否则使用原始结果
            const mergedResults = evaluationData?.filtered_results || evaluationData?.results;

            if (Array.isArray(mergedResults)) {
              const qaDataWithScores = mergedResults.map((resultItem, index) => ({
                ...qaData[index],
                evaluation: resultItem.evaluation,
                average_score: resultItem.average_score
              }));
              
              setQAResults(qaDataWithScores);
              message.success('问答对评估完成');
            } else {
              setQAResults(qaData);
              message.warning('评估API返回的数据格式异常，使用原始问答对数据');
            }
          } else {
            // 如果评估请求失败，仍然使用原始问答对数据
            setQAResults(qaData);
            message.warning('问答对评估失败，使用原始问答对数据');
          }
        } catch (error) {
          console.error('评估问答对失败:', error);
          // 评估失败时仍然使用原始问答对数据
          setQAResults(qaData);
          message.warning('问答对评估失败，使用原始问答对数据');
        }
        message.destroy();
        message.success(`成功生成 ${qaData.length} 个问答对`);
        
        // 切换到结果展示页面
        setCurrent(1);
      } else {
        throw new Error(data.message || '处理失败');
      }
    } catch (error) {
      message.destroy();
      // 静默处理批量一键完成的失败，不再弹出警告/错误提示
      console.error('apiuse处理失败(静默):', error);
    } finally {
      setIsProcessing(false);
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

  // 获取下载进度状态图标
const getDownloadStatusIcon = (fileId) => {
  const status = downloadProgress[fileId];
  switch(status) {
    case 'downloading':
      return <span className="text-blue-500 mr-2">⏳</span>;
    case 'success':
      return <span className="text-green-500 mr-2">✓</span>;
    case 'error':
      return <span className="text-red-500 mr-2">✗</span>;
    default:
      return null;
  }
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
            accept=".txt"
          />
          <p className="text-gray-500 mb-4">
            点击上传文件
            <br />
            支持TXT格式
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
              className={`border-0 px-6 py-2 text-sm font-medium rounded-lg transition-all ${files.length === 0 || isProcessing ? 'bg-gray-300 text-gray-500 cursor-not-allowed' : 'bg-green-600 hover:bg-green-700 text-white shadow-lg hover:shadow-xl'}`}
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
                        {getDownloadStatusIcon(fileWrapper.file_id)}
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

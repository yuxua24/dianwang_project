import React, { useState, useEffect } from 'react';

const Table = () => {
  const [data, setData] = useState([]);

  const fetchData = async () => {
    // 模拟后端返回数据
    const fetchedData = [
      {
        filename: 'file1.txt',
        question: '一对夫妻可以生育多少个子女？',
        answer: '根据最新政策，一对夫妻可以生育三个子女。',
        evaluations: [
          {
            model: '模型1',
            evaluation_scores: {
              relevance: 0.9,
              completeness: 0.8666666667,
              accuracy: 1.0,
              reasonableness: 0.9,
              agnosticism: 0.5
            },
            average_score: 0.8333333333
          },
          {
            model: '模型2',
            evaluation_scores: {
              relevance: 0.85,
              completeness: 0.8,
              accuracy: 0.9,
              reasonableness: 0.88,
              agnosticism: 0.6
            },
            average_score: 0.806
          },
          {
            model: '模型3',
            evaluation_scores: {
              relevance: 0.92,
              completeness: 0.87,
              accuracy: 0.95,
              reasonableness: 0.91,
              agnosticism: 0.55
            },
            average_score: 0.84
          }
        ]
      },
      {
        filename: 'file2.txt',
        question: '地球绕太阳一圈需要多久？',
        answer: '地球绕太阳一圈大约需要365天。',
        evaluations: [
          {
            model: '模型1',
            evaluation_scores: {
              relevance: 1.0,
              completeness: 0.95,
              accuracy: 1.0,
              reasonableness: 0.98,
              agnosticism: 0.9
            },
            average_score: 0.966
          },
          {
            model: '模型2',
            evaluation_scores: {
              relevance: 0.95,
              completeness: 0.9,
              accuracy: 0.97,
              reasonableness: 0.96,
              agnosticism: 0.88
            },
            average_score: 0.932
          },
          {
            model: '模型3',
            evaluation_scores: {
              relevance: 1.0,
              completeness: 0.92,
              accuracy: 1.0,
              reasonableness: 0.99,
              agnosticism: 0.9
            },
            average_score: 0.962
          }
        ]
      }
    ];

    setData(fetchedData);
  };

  useEffect(() => {
    fetchData();
  }, []);

  return (
    <div className="container mx-auto p-4">
      <table className="table-fixed w-full border-collapse border border-gray-300 text-sm rounded-lg overflow-hidden">
        <thead>
          <tr className="bg-[#D7ECEB]">
            <th className="border-b px-2 py-2 w-24 text-left text-[#00A096]">文件名</th>
            <th className="border-b px-2 py-2 w-2/5 text-[#08A496]">问答对</th>
            <th className="border-b px-2 py-2 w-28 text-center text-[#34B4AC]">评估模型</th>
            <th className="border-b px-2 py-2 w-14 text-center text-[#5BBEB7]">相关度</th>
            <th className="border-b px-2 py-2 w-14 text-center text-[#5BBEB7]">完整度</th>
            <th className="border-b px-2 py-2 w-14 text-center text-[#5BBEB7]">准确度</th>
            <th className="border-b px-2 py-2 w-14 text-center text-[#5BBEB7]">合理性</th>
            <th className="border-b px-2 py-2 w-14 text-center text-[#5BBEB7]">客观性</th>
            <th className="border-b px-2 py-2 w-16 text-center text-[#34B4AC]">平均评分</th>
          </tr>
        </thead>
        <tbody>
          {data.map(({ filename, question, answer, evaluations }) =>
            evaluations.map((evalItem, idx) => (
              <tr key={`${filename}-${evalItem.model}`} className="bg-[#D7F0E9]">
                {idx === 0 && (
                  <>
                    <td
                      className="border-b px-2 py-2 align-top"
                      rowSpan={evaluations.length}
                    >
                      {filename}
                    </td>
                    <td
                      className="border-b px-2 py-2 align-top"
                      rowSpan={evaluations.length}
                    >
                      <textarea
                        value={`问：${question}\n答：${answer}`}
                        readOnly
                        className="w-full h-24 px-2 py-1 border border-[#08A496] bg-[#D7ECEB] text-xs text-[#000000] resize-none rounded-lg focus:outline-none"
                      />
                    </td>
                  </>
                )}
                <td className="border-b px-2 py-2 text-center">{evalItem.model}</td>
                <td className="border-b px-2 py-2 text-center">{evalItem.evaluation_scores.relevance}</td>
                <td className="border-b px-2 py-2 text-center">{evalItem.evaluation_scores.completeness}</td>
                <td className="border-b px-2 py-2 text-center">{evalItem.evaluation_scores.accuracy}</td>
                <td className="border-b px-2 py-2 text-center">{evalItem.evaluation_scores.reasonableness}</td>
                <td className="border-b px-2 py-2 text-center">{evalItem.evaluation_scores.agnosticism}</td>
                <td className="border-b px-2 py-2 text-center">{evalItem.average_score.toFixed(3)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
};

export default Table;

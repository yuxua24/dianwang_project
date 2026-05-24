import React, { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { observer } from 'mobx-react'
import ReactMarkdown from 'react-markdown'
import { message } from 'antd'
import {
    Sparkle,
    MessageCircle,
    Send,
    Plus,
    Settings,
    User,
    Bot,
    Trash2,
    RotateCcw,
    Loader2,
    Zap,
    Layers,
    BookOpen,
} from 'lucide-react'
import {
    Button,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    ScrollArea,
    Textarea,
    Separator,
    Avatar,
    AvatarFallback,
    AvatarImage
} from '../../components/ui'
import { storeGlobalUser } from '../../store/globalUser'
import { SERVER_URL } from '../../utils'
import DatabaseSelector from '../../components/DatabaseSelector'
import RetrievalInfo from '../../components/RetrievalInfo'
import RetrievalHyperGraph from '../../components/RetrievalHyperGraph'
import { getModelConfigByName, getAllModels, deleteConfig } from '../../../config/modelConfigs';
// Removed duplicate import of SERVER_URL
// Removed duplicate import of message
import { Brain, MessageSquare, Code, Database, Globe, Search, FileText, RefreshCw } from 'lucide-react';

// 图标组件映射
const IconMap = {
  Brain,
  Bot,
  MessageSquare,
  Code,
  Settings,
  Database,
  Globe,
  Zap,
  RefreshCw,
  Search,
  FileText
};

// 渲染图标的函数 - 增大图标大小
const renderIcon = (iconName) => {
  const IconComponent = IconMap[iconName];
  return IconComponent ? <IconComponent style={{ width: '1.25rem !important', height: '1.25rem !important', minWidth: '1.25rem !important', minHeight: '1.25rem !important' }} className="mr-2 text-current" /> : null;
};

const HyperRAGHome = () => {
    // Navigation
    const navigate = useNavigate();

    // State
    const [conversations, setConversations] = useState([])
    const [activeConversationId, setActiveConversationId] = useState('')
    const [inputValue, setInputValue] = useState('')
    const [selectedModel, setSelectedModel] = useState('')
    const [isLoading, setIsLoading] = useState(false)

    // Storage keys
    const STORAGE_KEYS = {
        CONVERSATIONS: 'hyperrag_conversations_v2',
        ACTIVE_ID: 'hyperrag_active_conversation_v2'
    }

    // 初始化模型选择
    useEffect(() => {
        const models = getAllModels();
        if (models.length > 0) {
            // 设置选中的模型为第一个模型
            setSelectedModel(models[0].name);
        }
    }, []);

    // Utility functions
    const saveToStorage = () => {
        localStorage.setItem(STORAGE_KEYS.CONVERSATIONS, JSON.stringify(conversations))
        localStorage.setItem(STORAGE_KEYS.ACTIVE_ID, activeConversationId)
    }

    const loadFromStorage = () => {
        try {
            const savedConversations = localStorage.getItem(STORAGE_KEYS.CONVERSATIONS)
            const savedActiveId = localStorage.getItem(STORAGE_KEYS.ACTIVE_ID)

            if (savedConversations) {
                const parsed = JSON.parse(savedConversations)
                setConversations(parsed)

                if (savedActiveId && parsed.find((c) => c.id === savedActiveId)) {
                    setActiveConversationId(savedActiveId)
                } else if (parsed.length > 0) {
                    setActiveConversationId(parsed[0].id)
                }
            } else {
                // Create default conversation
                const defaultConv = {
                    id: 'default',
                    title: 'Chat 1',
                    messages: [],
                    createdAt: new Date()
                }
                setConversations([defaultConv])
                setActiveConversationId('default')
            }
        } catch (error) {
            console.error('Failed to load from storage:', error)
        }
    }

    const createNewConversation = () => {
        const newConv = {
            id: Date.now().toString(),
            title: `聊天 ${new Date().toLocaleTimeString()}`,
            messages: [],
            createdAt: new Date()
        }
        setConversations(prev => [newConv, ...prev])
        setActiveConversationId(newConv.id)
    }

    const deleteConversation = (id) => {
        setConversations(prev => prev.filter(c => c.id !== id))
        if (activeConversationId === id) {
            const remaining = conversations.filter(c => c.id !== id)
            if (remaining.length > 0) {
                setActiveConversationId(remaining[0].id)
            } else {
                createNewConversation()
            }
        }
    }

    const clearAllChats = () => {
        setConversations([])
        createNewConversation()
    }

    const activeConversation = conversations.find(c => c.id === activeConversationId)

    const addMessage = (content, role, extraData = null) => {
        const newMessage = {
            id: Date.now(),
            content,
            role,
            timestamp: new Date(),
            // 添加检索信息字段
            entities: extraData?.entities || [],
            hyperedges: extraData?.hyperedges || [],
            text_units: extraData?.text_units || []
        }

        setConversations(prev =>
            prev.map(conv =>
                conv.id === activeConversationId
                    ? { ...conv, messages: [...conv.messages, newMessage] }
                    : conv
            )
        )
    }

    const updateLastMessage = (content, extraData = null) => {
        setConversations(prev =>
            prev.map(conv =>
                conv.id === activeConversationId
                    ? {
                        ...conv,
                        messages: conv.messages.map((msg, index) =>
                            index === conv.messages.length - 1
                                ? {
                                    ...msg,
                                    content,
                                    // 如果有新的检索信息，更新它们
                                    entities: extraData?.entities || msg.entities || [],
                                    hyperedges: extraData?.hyperedges || msg.hyperedges || [],
                                    text_units: extraData?.text_units || msg.text_units || []
                                }
                                : msg
                        )
                    }
                    : conv
            )
        )
    }

    const handleSubmit = async () => {
        if (!inputValue.trim() || isLoading) return

        const userMessage = inputValue.trim()
        setInputValue('')
        setIsLoading(true)

        // Add user message
        addMessage(userMessage, 'user')

        // Add loading assistant message
        addMessage('正在思考中...', 'assistant')

        try {
            const response = await fetch(`${SERVER_URL}/hyperrag/query`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    question: userMessage,
                    mode: 'hyper',
                    top_k: 60,
                    max_token_for_text_unit: 1600,
                    max_token_for_entity_context: 300,
                    max_token_for_relation_context: 1600,
                    only_need_context: false,
                    response_type: 'Multiple Paragraphs',
                    database: storeGlobalUser.selectedDatabase
                }),
            })

            if (!response.ok) {
                throw new Error(`Network error: ${response.status}`)
            }

            const data = await response.json()

            if (data.success) {
                // 构建响应内容，包含检索信息摘要
                let responseContent = data.response || 'No response content'

                responseContent += `\n\n---\n*Mode: Hyper-RAG*`

                // 更新消息，包含检索信息
                updateLastMessage(responseContent, {
                    entities: data.entities || [],
                    hyperedges: data.hyperedges || [],
                    text_units: data.text_units || []
                })
            } else {
                throw new Error(data.message || 'Query failed')
            }
        } catch (error) {
            console.error('Error sending message:', error)
            updateLastMessage(`Sorry, an error occurred: ${error instanceof Error ? error.message : 'Unknown error'}`)
        } finally {
            setIsLoading(false)
        }
    }

    const handleKeyPress = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            handleSubmit()
        }
    }

    // 更新设置到服务器
    const updateSettings = async (modelName) => {
        try {
            const modelConfig = getModelConfigByName(modelName);
            /* 
            if (!modelConfig) {
                message.error('未找到模型配置');
                return;
            } */

            // 发送完整的模型配置数据到服务器
            const response = await fetch(`${SERVER_URL}/settings`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(modelConfig),
            });

            /*if (!response.ok) {
                throw new Error(`更新设置失败: ${response.status}`);
            }

            const data = await response.json();
            if (data.success) {
                console.log('设置已更新为hyper模式');
            } else {
                message.error(data.message || '更新设置失败');
            }
        */ } catch (error) {
            console.error('更新设置失败:', error);
            message.error(`更新设置失败: ${error.message}`);
        } 
 };
    
    // Effects
    useEffect(() => {
        storeGlobalUser.restoreSelectedDatabase()
        storeGlobalUser.loadDatabases()
        loadFromStorage()
        
        // 初始化时设置固定的查询模式为hyper
        localStorage.setItem('queryMode', 'hyper');
        updateSettings('hyper');
    }, [])

    useEffect(() => {
        if (conversations.length > 0) {
            saveToStorage()
        }
    }, [conversations, activeConversationId])
  return (
  <>
    <div className="flex bg-gray-50">
      {/* Sidebar */}
      <div className="w-52 bg-gray-100 border-r border-gray-200 flex flex-col">
        
        {/* 模型选择 */}
        <div className="flex items-center space-x-1 p-3">
          <div className="flex flex-col bg-gray-100 rounded-lg p-1 w-full space-y-1">
            <div className="flex items-center space-x-2 mb-3">
              <Settings className="w-5 h-5 shrink-0 text-gray-500" />
              <span className="font-medium text-gray-700 text-sm">大模型:</span>
            </div>

            {/* 从配置生成的模型按钮 */}
            <div className="flex flex-col space-y-2 mt-3">
              {getAllModels().map((model) => (
                <div key={model.name} className="flex items-center space-x-2 w-full">
                  <button
                    onClick={() => {
                      updateSettings(model.name);
                      setSelectedModel(model.name);
                      message.success(`已切换到 ${model.name} 模型`);
                    }}
                    className={`flex items-center space-x-2 px-4 py-2 rounded-md text-sm font-medium transition-all duration-200 cursor-pointer w-full
                      ${model.name === selectedModel ? 'bg-green-100 text-black-800 shadow-sm' : 'bg-white text-gray-800'}
                      hover:bg-gray-200
                    `}
                  >
                    <span>{model.name}</span>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => {
                      // 防止删除最后一个模型
                      if (getAllModels().length <= 1) {
                        message.error('至少保留一个模型');
                        return;
                      }
                      
                      // 调用删除函数
                      deleteConfig(model.name);
                      message.success(`已删除 ${model.name} 模型`);
                    }}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              ))}

              {/* 添加新模型按钮 */}
              <button
                onClick={() => {
                  navigate('/AddModel');
                }}
                className="flex items-center space-x-2 px-4 py-2 rounded-md text-sm font-medium transition-all duration-200 cursor-pointer w-full text-gray-600 hover:bg-gray-200"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>添加新模型</span>
              </button>
            </div>
          </div>
        </div>

        {/* Header */}
        <Separator className="my-3" />
        <div className="p-4 border-b border-gray-200">
          <Button onClick={createNewConversation} className="w-full" variant="outline">
            <Plus className="w-4 h-4 mr-2" />
            新聊天
          </Button>
        </div>

        {/* Conversations List */}
        <ScrollArea className="flex-1 p-2">
          <div className="space-y-2">
            {conversations.map((conv) => (
              <div
                key={conv.id}
                className={`group p-1 rounded-lg cursor-pointer transition-colors ${
                  activeConversationId === conv.id
                    ? 'bg-blue-50 border border-blue-200'
                    : 'hover:bg-gray-50'
                }`}
                onClick={() => setActiveConversationId(conv.id)}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2 flex-1 min-w-0">
                    <MessageCircle className="w-4 h-4 text-gray-500" />
                    <span className="text-sm font-medium text-gray-900 truncate">
                      {conv.title}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="opacity-0 group-hover:opacity-100 h-6 w-6"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteConversation(conv.id);
                    }}
                  >
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>

        {/* Controls */}
        <div className="p-4 border-t border-gray-200 space-y-4">
          <Button variant="outline" onClick={clearAllChats} className="w-full">
            <RotateCcw className="w-4 h-4 mr-2" />
            清除所有聊天
          </Button>
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col">
        
        {/* Top Bar */}
        <div className="bg-white border-b border-gray-200 p-4">
          <div className="flex items-center justify-between w-full">
            <div className="flex items-center space-x-2">
              <span className="font-medium text-gray-700">数据库：</span>
              <DatabaseSelector
                mode="buttons"
                showCurrent={true}
                showRefresh={true}
                placeholder=""
                style={{}}
                size="small"
                onChange={() => {}}
                disabled={false}
              />
            </div>
          </div>
        </div>

        {/* Chat Area */}
        <div className="flex-1 flex flex-col">
          
          {/* Messages */}
          <ScrollArea className="p-4 pb-0 h-[calc(100vh-210px)] bg-white">
            {activeConversation?.messages.length === 0 ? (
              <div className="flex-1 flex items-center justify-center mt-20">
                <div className="text-center">
                  <h3 className="text-lg font-medium text-gray-900 mb-2">
                    欢迎使用智能问答系统
                  </h3>
                  <p className="text-gray-500 max-w-md">
                    可以向我询问关于你的知识库的任何问题。我会使用先进的 RAG 技术帮助你找到所需的信息。
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-6 mx-auto">
                {activeConversation?.messages.map((message) => (
                  <div key={message.id + message.content} className="flex space-x-4">
                    <Avatar>
                      {message.role === 'user' ? (
                        <AvatarFallback>
                          <User className="w-5 h-5" />
                        </AvatarFallback>
                      ) : (
                        <AvatarFallback>
                          <Bot className="w-5 h-5" />
                        </AvatarFallback>
                      )}
                    </Avatar>

                    <div className="flex-1 space-y-2">
                      <div className="flex items-center space-x-2">
                        <span className="font-medium text-gray-900">
                          {message.role === 'user' ? 'You' : 'Hyper-RAG'}
                        </span>
                        <span className="text-xs text-gray-500">
                          {new Date(message.timestamp).toLocaleTimeString()}
                        </span>
                      </div>

                      <div
                        className={`rounded-lg p-4 ${
                          message.role === 'user'
                            ? 'bg-blue-50 border border-blue-200'
                            : 'bg-gray-50 border border-gray-200'
                        }`}
                      >
                        {message.role === 'assistant' ? (
                          <div className="flex">
                            <div className="flex-1 prose prose-sm z-0">
                              <ReactMarkdown
                                components={{
                                  p: ({ children }) => (
                                    <p className="mb-2 last:mb-0">{children}</p>
                                  ),
                                  code: ({ children, className }) => (
                                    <code
                                      className={`${className} bg-gray-100 px-1 rounded`}
                                    >
                                      {children}
                                    </code>
                                  ),
                                  pre: ({ children }) => (
                                    <pre className="bg-gray-100 p-3 rounded-md overflow-x-auto">
                                      {children}
                                    </pre>
                                  ),
                                }}
                              >
                                {message.content}
                              </ReactMarkdown>
                            </div>
                            <div className="flex-[0.7] overflow-auto pl-2 z-10">
                              {/* 显示检索信息 */}
                              <RetrievalInfo
                                entities={message.entities || []}
                                hyperedges={message.hyperedges || []}
                                textUnits={message.text_units || []}
                              />

                              {/* 超图可视化展示 */}
                              {((message.entities && message.entities.length > 0) ||
                                (message.hyperedges && message.hyperedges.length > 0)) && (
                                <div className="mt-4">
                                  <RetrievalHyperGraph
                                    entities={message.entities || []}
                                    hyperedges={message.hyperedges || []}
                                    height="400px"
                                    graphId={`retrieval-graph-${message.id}`}
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        ) : (
                          <p className="text-gray-900 whitespace-pre-wrap m-0">
                            {message.content}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>

          {/* Input Area */}
          <div className="border-t border-gray-200 bg-white p-2">
            <div className="max-w-4xl mx-auto">
              <div className="flex space-x-4 items-center">
                <Textarea
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyPress={handleKeyPress}
                  placeholder="询问任何问题..."
                  className="flex-1 h-7 resize-none"
                  disabled={isLoading}
                />
                <Button
                  onClick={handleSubmit}
                  disabled={!inputValue.trim() || isLoading}
                  size="lg"
                  className="px-6"
                >
                  {isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </>
);}
export default observer(HyperRAGHome)
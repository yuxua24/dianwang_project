import { PageContainer, ProLayout, MenuDataItem } from '@ant-design/pro-components'
import { RouteType, router } from '@config/routes'
import { useAsyncEffect } from 'ahooks'
import { Menu } from 'antd'
import { useEffect, useState } from 'react'
import { Outlet, matchRoutes, useLocation, useNavigate } from 'react-router-dom'
import defaultProps from '@/_defaultProps'
import Settings from '@config/defaultSettings'
import { observer } from 'mobx-react'
import React from 'react'
import { routers } from '@config/routes/routers'
import { useTranslation } from 'react-i18next'
import { MenuUnfoldOutlined, MenuFoldOutlined } from '@ant-design/icons'

export enum ComponTypeEnum {
  MENU,
  PAGE,
  COMPON
}

// 自定义菜单项渲染组件
const CustomMenuItem = ({ 
  item, 
  selected, 
  onClick, 
  collapsed
}: { 
  item: MenuDataItem, 
  selected: boolean,
  onClick: () => void,
  collapsed: boolean
}) => {
  return (
    <div
      onClick={onClick}
      className={`flex items-center ${collapsed ? 'justify-center px-0' : 'justify-start px-6'} py-2 cursor-pointer transition-all duration-200 h-16 min-w-[180px] ${        selected 
          ? `bg-primary text-white ${collapsed ? 'rounded-md' : 'border-l-4 border-primary'}`  // 折叠时使用圆角背景
          : 'text-gray-700 hover:bg-gray-100'
      }`}
    >
      <div className={`flex ${collapsed ? 'justify-center' : 'justify-start'} items-center ${collapsed ? 'w-10 h-10' : 'w-6 h-6'}`}>
        {item.icon || <span className="w-5 h-5" />}
      </div>
      {!collapsed && <span className="ml-2">{item.name}</span>}
    </div>
  )
}

const BasicLayout: React.FC = props => {
  const { t } = useTranslation()
  const [pathname, setPathname] = useState(window.location.hash.replace('#', ''))
  const navigate = useNavigate()
  const location = useLocation()
  const matchRoute = matchRoutes(routers, location)
  const [collapsed, setCollapsed] = useState(false)

  const [showLayout, setShowLayout] = useState(false)

  /** 处理菜单权限隐藏菜单 */
  const reduceRouter = (routers: RouteType[]): RouteType[] => {
    return routers?.map(item => {
      if (item?.children) {
        const { children, ...extra } = item
        return {
          ...extra,
          routes: reduceRouter(item?.children),
          hideInMenu: item?.hideInMenu || item?.hidden
        }
      }

      // 菜单项名称已在路由配置中定义，无需额外翻译
      let translatedName = item?.name
      if (item?.path === '/Hyper/show') {
        translatedName = '超图展示'
      } else if (item?.path === '/Hyper/DB') {
        translatedName = '超图数据库'
      } else if (item?.path === '/Hyper/qa') {
        translatedName = '检索问答'
      } else if (item?.path === '/Hyper/files') {
        translatedName = '问答对生成'
      }  else if (item?.path === '/Setting') {
        translatedName = '图生文'
      }

      return {
        ...item,
        name: translatedName,
        hideInMenu: item?.hideInMenu || item?.hidden
      }
    }) as any
  }

  useEffect(() => {
    setPathname(window.location.hash.replace('#', ''))
    setShowLayout(!matchRoute?.[matchRoute?.length - 1]?.route?.hideLayout)
  }, [window.location.hash, matchRoute])

  // 处理菜单点击
  const handleMenuClick = (key: string) => {
    navigate(key || '/')
  }

  return (
    <>
      {showLayout ? (
        <ProLayout
          {...defaultProps}
          route={reduceRouter(router?.routes)?.[1]}
          location={{
            pathname
          }}
          style={{ paddingTop: 0 }}
          // 自定义菜单项渲染
          menuItemRender={(item, dom) => (
            <CustomMenuItem
              item={item}
              selected={pathname === item.path}
              onClick={() => handleMenuClick(item.path || '')}
              collapsed={collapsed}
            />
          )}
          menuProps={{
            collapsed,
            onClick: ({ key }) => handleMenuClick(key),
            style: { 
              backgroundColor: 'white',
              borderRight: '1px solid #f0f0f0'
            }
          }}
          ErrorBoundary={false}
          {...Settings}
        >
          <Outlet />
        </ProLayout>
      ) : (
        <Outlet />
      )}
    </>
  )
}

export default observer(BasicLayout)


import NotFoundPage from '@/404'
import App from '@/App'
import ErrorPage from '@/ErrorPage'
import Home from '@/pages/Home'
import Files from '@/pages/Hyper/Files'
import Graph from '@/pages/Hyper/Graph'
import HyperDB from '@/pages/Hyper/DB'
import Setting from '@/pages/Setting'
import APIPage from '@/pages/API'
import AddModel from '@/pages/AddModel'
import { HomeFilled, FileImageFilled,SmileFilled, FileAddOutlined, QuestionCircleOutlined, DeploymentUnitOutlined, DatabaseOutlined, SettingOutlined, ApiOutlined, PlusOutlined } from '@ant-design/icons'
import { Navigate } from 'react-router-dom'

export const routers = [
  {
    path: '/',
    element: <Navigate replace to="/Hyper/show" />
  },
  {
    path: '/',
    element: <App />,
    errorElement: <ErrorPage />,
    icon: <SmileFilled />,
    children: [
      {
        path: '/Hyper/qa',
        name: '检索问答',
        icon: <QuestionCircleOutlined />,
        // permissionObj: true,
        element: <Home />
      },
      {
        path: '/Hyper/show',
        name: '超图展示',
        icon: <DeploymentUnitOutlined />,
        // permissionObj: true,
        element: <Graph />
      },
      {
        path: '/Hyper/DB',
        name: 'HypergraphDB',
        icon: <DatabaseOutlined />,
        // permissionObj: true,
        element: <HyperDB />
      },
      {
        path: '/Hyper/files',
        name: '问答对生成',
        icon: <FileAddOutlined />,
        element: <Files />,
      },
      {
        path: '/Setting',
        name: '图生文',
        icon: <FileImageFilled />,
        // permissionObj: true,
        element: <Setting />
      },
      {
        path: '/AddModel',
        name: '添加模型',
        icon: <PlusOutlined />,
        hidden: true,
        element: <AddModel />
      }
    ]
  },
  {
    path: '*',
    element: <NotFoundPage />
  }
]

// Netlify Serverless 入口：复用 server.js 的 express 应用，
// 通过 serverless-http 适配为 AWS Lambda handler（Netlify Functions 底层）。
const fs = require('fs')
const path = require('path')
const os = require('os')

// 与 app.js 相同的预处理：util/request.js 在模块加载时会同步读取
// anonymous_token 文件，缺失会导致冷启动崩溃，必须先创建。
const tokenPath = path.resolve(os.tmpdir(), 'anonymous_token')
if (!fs.existsSync(tokenPath)) {
  fs.writeFileSync(tokenPath, '', 'utf-8')
}

const serverless = require('serverless-http')
const { constructServer } = require('../../server')
const generateConfig = require('../../generateConfig')

// 懒初始化（每个 Lambda 容器仅执行一次）：
// 1. generateConfig 与 app.js 启动逻辑一致（注册匿名 token 等）
// 2. constructServer 构建 express 应用（不监听端口）
let handlerPromise = null

function getHandler() {
  if (!handlerPromise) {
    handlerPromise = (async () => {
      await generateConfig()
      const app = await constructServer()
      return serverless(app)
    })()
  }
  return handlerPromise
}

exports.handler = async (event, context) => {
  // 允许 Lambda 容器复用，缓存 express 实例
  context.callbackWaitsForEmptyEventLoop = false
  const handler = await getHandler()
  return handler(event, context)
}

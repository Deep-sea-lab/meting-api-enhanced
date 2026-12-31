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

// zisi 打包器只追踪从本文件出发的静态 require 链。module/*.js 是
// main.js 在运行时动态 require 的（included_files 仅复制文件本身），
// 其第三方依赖不会被打包器发现。此处静态预加载这些依赖，
// 确保它们进入部署包（require 有缓存，不影响后续动态加载）。
require('axios')
require('crypto-js')
require('dotenv')
require('@neteasecloudmusicapienhanced/unblockmusic-utils')
require('qrcode')
require('xml2js')
// music-metadata 是纯 ESM 包（exports 仅含 import 条件），CJS require 在
// 旧运行时无法解析，改用动态 import（import 条件任何 Node 版本均可解析）。
// fire-and-forget 仅用于让打包器追踪并收录该包，加载失败不影响冷启动。
import('music-metadata').catch(() => {})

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

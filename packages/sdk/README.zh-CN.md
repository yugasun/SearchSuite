# @seekagent/sdk

[English](README.md) · [项目主页](https://github.com/yugasun/SearchSuite) · [交互式代码示例](https://searchsuite.vercel.app/#demo) · [开发文档](https://github.com/yugasun/SearchSuite/blob/main/docs/README.md)

[![npm](https://img.shields.io/npm/v/@seekagent/sdk)](https://www.npmjs.com/package/@seekagent/sdk)
![Node.js >=24](https://img.shields.io/badge/Node.js-%3E%3D24-339933?logo=node.js&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

独立于框架、类型安全的 TypeScript SDK，统一接入 **11 家搜索服务**和 **5 家网页内容服务**，支持显式有序主备切换。零运行时依赖，仅支持 ESM，需要 Node.js 24+。

> **迁移说明：** `@seekagent/sdk` 0.6.0 替代旧 SDK 导入 `searchsuite`，目录子路径 `searchsuite/catalog` 改为 `@seekagent/sdk/catalog`。将 `SearchSuite`、`SearchSuiteOptions`、`SearchSuiteError` 分别改为 `SeekAgent`、`SeekAgentOptions`、`SeekAgentError`，通用错误码改为 `SEEK_AGENT_ERROR`。各 Provider 的 API Key 环境变量不变。原 `searchsuite` npm 包不做修改，新包不提供旧名称别名。

## 安装与搜索

```sh
npm install @seekagent/sdk
```

在服务端环境中配置 `TAVILY_API_KEY`：

```ts
import { SeekAgent } from '@seekagent/sdk'

const client = new SeekAgent()
const response = await client.search({
  engine: 'tavily:advanced',
  query: 'Node.js documentation',
  maxResults: 5,
})
console.log(response.results)
```

使用 `engine: 'provider:mode'` 选择具体引擎，或使用 `provider: 'tavily'` 选择默认引擎。通过类型安全的 `providerOptions` 使用服务专属能力。通用结果、用量、耗时、warning 与错误采用 SDK 的统一契约。

显式 Provider 配置优先于环境变量中的凭据。SDK 不自动加载 `.env`，请使用 Node.js 的 `--env-file=.env` 或部署环境变量。不要在浏览器 bundle 或代码仓库中暴露 API Key。

## 获取网页内容

```ts
const page = await client.fetch({
  provider: 'tavily',
  url: 'https://nodejs.org/en/learn',
})
console.log(page.body.content)
```

支持 Tavily、Exa、DeepSeek、智谱和 TinyFish。搜索和内容获取为独立操作。

## 有序主备搜索

```ts
import { SearchRouter, SeekAgent } from '@seekagent/sdk'

const router = new SearchRouter({
  client: new SeekAgent(),
  routes: [
    { provider: 'tavily' },
    { provider: 'tinyfish' },
  ],
})

const response = await router.search({
  query: 'Node.js documentation',
  maxResults: 5,
  timeoutMs: 15_000,
})
console.log(response.results, response.routing)
```

为主备服务配置凭据后，Router 仅在符合条件的失败发生时切换到备用路由；成功（包括空结果）即停止。按顺序有界执行、严格校验能力、记录实际请求次数。不隐式重试、不探测服务、不跟踪健康状态、不缓存或自动排序 Provider。

## Provider 列表

| Provider | 默认搜索模式 | 网页内容 | 环境变量 |
| --- | --- | :---: | --- |
| 百度 Baidu | `web` | — | `BAIDU_API_KEY` 或 `QIANFAN_API_KEY` |
| 豆包 Doubao | `custom` | — | `DOUBAO_API_KEY` 或 `DOUBAO_SEARCH_API_KEY` |
| Tavily | `basic` | 支持 | `TAVILY_API_KEY` |
| Exa | `auto` | 支持 | `EXA_API_KEY` |
| Serper | `google` | — | `SERPER_API_KEY` |
| DeepSeek | `web` | 支持 | `DEEPSEEK_API_KEY` |
| 智谱 Zhipu | `web` | 支持 | `ZHIPU_API_KEY` |
| 博查 Bocha | `web` | — | `BOCHA_API_KEY` |
| 阿里云 Alibaba | `web` | — | `DASHSCOPE_API_KEY` |
| AnySearch | `web` | — | `ANYSEARCH_API_KEY`（可选） |
| TinyFish | `web` | 支持 | `TINYFISH_API_KEY` |

阿里云需要显式配置工作空间 `baseUrl`，AnySearch 支持匿名搜索。所有引擎模式、能力和选项见 [Provider 指南](https://github.com/yugasun/SearchSuite/blob/main/docs/providers.md)。

静态 Provider 元数据无需初始化服务或发起请求即可读取：

```ts
import { providerCatalog } from '@seekagent/sdk/catalog'

console.log(providerCatalog.map(({ id, engines, fetch }) => ({ id, engines, fetch })))
```

## 更多文档

![SeekAgent 架构图](docs/architecture.svg)

- [入门指南](https://github.com/yugasun/SearchSuite/blob/main/docs/getting-started.md)
- [API 参考](https://github.com/yugasun/SearchSuite/blob/main/docs/api-reference.md)
- [Provider 指南](https://github.com/yugasun/SearchSuite/blob/main/docs/providers.md)
- [主备路由](https://github.com/yugasun/SearchSuite/blob/main/docs/routing.md)
- [独立 CLI](https://github.com/yugasun/SearchSuite/tree/main/packages/cli)
- [示例代码](https://github.com/yugasun/SearchSuite/tree/main/examples)

[MIT License](LICENSE)

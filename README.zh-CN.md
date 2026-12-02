# SearchSuite

[English](README.md)

[![CI](https://github.com/yugasun/SearchSuite/actions/workflows/ci.yml/badge.svg)](https://github.com/yugasun/SearchSuite/actions/workflows/ci.yml)
![Node.js >=24](https://img.shields.io/badge/Node.js-%3E%3D24-339933?logo=node.js&logoColor=white)
![ESM only](https://img.shields.io/badge/modules-ESM--only-blue)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[![npm version](https://img.shields.io/npm/v/searchsuite)](https://www.npmjs.com/package/searchsuite) · [项目主页](https://searchsuite.vercel.app)

用一套类型安全的 API 接入百度、豆包、Tavily、Exa、Serper、DeepSeek、智谱、博查、
阿里云、AnySearch 和 TinyFish 搜索，并通过 Tavily、Exa、DeepSeek、智谱和 TinyFish 获取网页内容。

SearchSuite 是独立于框架的 TypeScript SDK。调用方只需要选择 Provider，
再使用搜索或内容获取接口：

![SearchSuite 架构图](docs/architecture.svg)

请求流程和组件职责详见[架构文档](docs/architecture.md)。

```ts
import { SearchSuite } from 'searchsuite'

const client = new SearchSuite()
const response = await client.search({
  provider: 'tavily',
  query: 'Recent advances in AI agent search',
  maxResults: 5,
})

const page = await client.fetch({
  provider: 'deepseek',
  url: 'https://example.com/article',
})
```

## 特性

- 根据 Provider 推断 `providerOptions` 和响应类型。
- 统一结果、用量、延迟、warning 和稳定的错误类型。
- 使用原生 `fetch`、`AbortSignal`；仅支持 ESM，零运行时依赖。
- Provider Adapter 保持轻量，不隐藏重试、回退、路由或缓存逻辑。
- 提供 Provider-backed 的 `fetch()` 内容获取接口，并导出与 dsh-web 兼容的
  `WebFetchProvider` 契约。

## 环境要求

- Node.js 24 或更高版本
- ESM 项目；不支持 CommonJS 和 `require()`

## 安装

从 npm 安装 SearchSuite：

```sh
npm install searchsuite
```

## 快速开始

在服务端环境中设置 Provider 凭据，然后调用 SDK：

```js
import { SearchSuite } from 'searchsuite'

// searchsuite 会读取配置的 TAVILY_API_KEY
const client = new SearchSuite()
const response = await client.search({
  provider: 'tavily',
  query: 'Recent advances in AI agent search',
  maxResults: 5,
})

for (const result of response.results) {
  console.log(result.title, result.url)
}
```

SearchSuite 会在 Provider 首次使用时读取环境变量，但不会自行加载 `.env` 文件；
本地开发可使用 Node.js `--env-file=.env`，生产环境请使用部署平台的密钥配置。
不要将凭据暴露到浏览器 bundle 或提交到代码仓库。

## 顺序故障切换

使用可选的 `SearchRouter`，按优先顺序配置主搜索 Provider 和备用 Provider：

```ts
import { SearchRouter, SearchSuite } from 'searchsuite'

const router = new SearchRouter({
  client: new SearchSuite(),
  routes: [
    { provider: 'tavily' },
    { provider: 'tinyfish' },
  ],
})

const response = await router.search({ query: '固态电池最新研究论文' })
console.log(response.routing, response.results)
```

配置对应 Provider 的凭据即可使用。限流、可重试的上游不可用错误、超时或额度耗尽时，
依次切换至下一路由；成功（含空结果）、认证失败、无效请求或配置、不支持的能力及调用方取消均停止执行。
所有路由尝试均严格保留请求能力。默认最多尝试所有已配置路由，设置 `execution.maxAttempts: 1`
可禁用备用路由。总超时默认使用 client 的超时配置；未指定 `execution.perAttemptTimeoutMs` 时，
每次尝试可使用的时间为剩余总预算除以剩余允许尝试次数。
`routing.attempts` 和 `routing.requestCount` 记录尝试详情及实际网络请求数，失败的 SDK 错误也可附带诊断。
详见[顺序故障切换指南](docs/routing.md)。

## 支持的 Provider

| Provider | 默认搜索模式 | 环境变量 |
| --- | --- | --- |
| Baidu | `baidu:web`, `baidu:ai` | `BAIDU_API_KEY` 或 `QIANFAN_API_KEY` |
| Doubao | `doubao:custom`, `doubao:global` | `DOUBAO_API_KEY` 或 `DOUBAO_SEARCH_API_KEY` |
| Tavily | `tavily:basic`, `tavily:advanced`, `tavily:fast`, `tavily:ultra-fast` | `TAVILY_API_KEY` |
| Exa | `exa:auto`, `exa:keyword`, `exa:neural` | `EXA_API_KEY` |
| Serper | `serper:google` | `SERPER_API_KEY` |
| DeepSeek | `deepseek:web` | `DEEPSEEK_API_KEY` |
| Zhipu（智谱） | `zhipu:web` | `ZHIPU_API_KEY` |
| Bocha（博查） | `bocha:web` | `BOCHA_API_KEY` |
| Alibaba（阿里云） | `alibaba:web` | `DASHSCOPE_API_KEY`；必须显式配置工作空间 `baseUrl` |
| AnySearch | `anysearch:web` | `ANYSEARCH_API_KEY`（可选，未配置时使用匿名额度） |
| TinyFish | `tinyfish:web` | `TINYFISH_API_KEY` |

切换 Provider 只需更换 `provider`：

```ts
const response = await client.search({
  provider: 'exa',
  query: 'Recent advances in AI agent search',
})
```

显式 Provider 配置优先于环境变量，环境变量优先于 Provider 默认值。有关能力、
限制、选项和标准化字段，请参阅 [Provider 指南](docs/providers.md)。

阿里云除 API Key 外，还必须显式设置工作空间所在区域的 origin：

```ts
const alibaba = new SearchSuite({
  providers: { alibaba: { baseUrl: 'https://dashscope.aliyuncs.com' } },
})
const response = await alibaba.search({
  provider: 'alibaba',
  query: 'Recent AI research',
  providerOptions: { model: 'qwen-plus' },
})
```

请使用与工作空间匹配的区域 origin。阿里云返回模型生成的回答和搜索来源，可能同时
产生模型/token 和搜索费用。`maxResults` 只在本地裁剪返回的来源。Tavily、Exa、
DeepSeek、智谱和 TinyFish 也支持网页内容获取。

## 文档

- [入门指南](docs/getting-started.md)
- [Provider 和能力矩阵](docs/providers.md)
- [顺序故障切换](docs/routing.md)
- [API 参考](docs/api-reference.md)
- [开发与发布检查](docs/development.md)
- [架构](docs/architecture.md)
- [路线图](docs/roadmap.md)

## 贡献与安全

开发和评审规范见 [CONTRIBUTING.md](CONTRIBUTING.md)，问题反馈见
[SUPPORT.md](SUPPORT.md)，安全漏洞请按 [SECURITY.md](SECURITY.md) 的私密流程报告。
不要在 Issue 或 Pull Request 中包含 API Key、Authorization Header、`.env` 文件或
未经脱敏的 Provider 数据。

## 许可证

SearchSuite 使用 [MIT License](LICENSE)。

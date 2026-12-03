# SeekAgent

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/brand/logo-dark.svg">
  <img src="site/brand/logo.svg" width="240" alt="SeekAgent">
</picture>

[English](README.md) · [项目主页](https://searchsuite.vercel.app) · [交互式代码示例](https://searchsuite.vercel.app/#demo) · [开发文档](docs/README.md)

[![CI](https://github.com/yugasun/SearchSuite/actions/workflows/ci.yml/badge.svg)](https://github.com/yugasun/SearchSuite/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@seekagent/sdk?label=SDK)](https://www.npmjs.com/package/@seekagent/sdk)
![Node.js >=24](https://img.shields.io/badge/Node.js-%3E%3D24-339933?logo=node.js&logoColor=white)
![ESM only](https://img.shields.io/badge/modules-ESM--only-blue)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**面向 AI Agent 的可靠搜索。**

通过统一接口接入 **11 家搜索服务**和 **5 家网页内容服务**。选择自己喜欢的搜索引擎，无需重写应用即可切换 Provider，也可以配置有序主备，提高搜索可靠性。

> **从 SearchSuite 迁移？** SeekAgent 的新包为 `@seekagent/sdk` 0.6.0 和 `@seekagent/cli` 0.1.0。将旧 SDK 的 `searchsuite`（含 `searchsuite/catalog`）导入改为 `@seekagent/sdk`（或 `@seekagent/sdk/catalog`），并将 `SearchSuite`、`SearchSuiteOptions`、`SearchSuiteError` 分别改为 `SeekAgent`、`SeekAgentOptions`、`SeekAgentError`。通用错误码改为 `SEEK_AGENT_ERROR`。将旧 CLI 包 `@searchsuite/cli` 改为 `@seekagent/cli`，命令 `searchsuite` 改为 `seekagent`，CLI 配置前缀从 `SEARCHSUITE_` 改为 `SEEKAGENT_`。各 Provider 的 API Key 环境变量不变。原 `searchsuite` npm 包保持独立且不做修改；新包不提供旧名称别名。

## 选择接入方式

| 使用场景 | 接入方式 |
| --- | --- |
| 在 TypeScript / Node.js 应用中搜索和获取网页内容 | [`@seekagent/sdk`](packages/sdk/README.zh-CN.md) — 零运行时依赖 SDK |
| 在终端中搜索、获取正文或配置有序主备 | [`@seekagent/cli`](packages/cli/README.md) — 独立 CLI |
| 为支持 Shell 的 AI Agent 提供可复用搜索能力 | [SeekAgent Skill](skills/seekagent/SKILL.md) — 基于 CLI |

需要 Node.js 24 或更高版本，SDK 仅支持 ESM。通过[交互式代码示例](https://searchsuite.vercel.app/#demo)，可在浏览器中配置搜索、网页内容获取或有序主备切换，并复制 CLI 或 TypeScript 代码。示例在本地生成，不发起 Provider 请求，也不需要 API Key。

## 快速开始

### CLI

无需全局安装，即可查看支持的 Provider 和官方 API Key 获取指引：

```sh
npx @seekagent/cli providers --format text
npx @seekagent/cli auth tavily --format text
```

`providers` 和 `auth` 展示本地配置状态和官方 API Key 获取页面，不调用 Provider API，也不验证凭据。为 `auth` 添加 `--open` 可请求打开浏览器。

将 API Key 设置为环境变量，或写入当前工作目录的 `.env`：

```dotenv
TAVILY_API_KEY=<your-api-key>
```

执行搜索和网页内容获取：

```sh
npx @seekagent/cli search Node.js documentation --provider tavily --max-results 5
npx @seekagent/cli fetch https://nodejs.org/en/learn --provider tavily --format text
```

未显式指定 Provider 时，CLI 依次使用命令对应的环境变量默认值（`SEEKAGENT_ENGINE` 或 `SEEKAGENT_FETCH_PROVIDER`）、Provider 列表中首个符合条件且已配置凭据的服务。不隐式添加备用 Provider。建议使用环境变量而非命令行参数传入密钥，避免泄露到 Shell 历史记录中。

也可以通过 `npm install -g @seekagent/cli` 全局安装，然后直接使用 `seekagent` 命令。

[CLI README →](packages/cli/README.md) · [CLI 完整指南 →](docs/cli.md)

### TypeScript SDK

```sh
npm install @seekagent/sdk
```

在服务端环境中配置 `TAVILY_API_KEY` 后：

```ts
import { SeekAgent } from '@seekagent/sdk'

const client = new SeekAgent()
const response = await client.search({
  engine: 'tavily:advanced',
  query: 'Recent advances in AI agent search',
  maxResults: 5,
})

for (const result of response.results) {
  console.log(result.title, result.url)
}

const page = await client.fetch({
  provider: 'tavily',
  url: 'https://nodejs.org/en/learn',
})
console.log(page.body.content)
```

使用 `provider: 'tavily'` 可直接选择该服务的默认引擎。SDK 自动推断 Provider 专属参数和响应类型，并将各服务的通用结果字段标准化。

与 CLI 不同，SDK 不自动加载 `.env`，请使用服务端环境变量或 Node.js 的 `--env-file=.env`。不要在浏览器 bundle 或代码仓库中暴露 API Key。

[SDK 入门指南 →](docs/getting-started.md) · [API 参考 →](docs/api-reference.md)

## 支持的 Provider

以下服务均支持搜索。每行第一个模式为默认模式；使用 `provider:mode` 可指定具体引擎。

| Provider | 搜索模式 | 网页内容 | 凭据环境变量 |
| --- | --- | :---: | --- |
| 百度 Baidu | `web`, `ai` | — | `BAIDU_API_KEY` 或 `QIANFAN_API_KEY` |
| 豆包 Doubao | `custom`, `global` | — | `DOUBAO_API_KEY` 或 `DOUBAO_SEARCH_API_KEY` |
| Tavily | `basic`, `advanced`, `fast`, `ultra-fast` | 支持 | `TAVILY_API_KEY` |
| Exa | `auto`, `keyword`, `neural` | 支持 | `EXA_API_KEY` |
| Serper | `google` | — | `SERPER_API_KEY` |
| DeepSeek | `web` | 支持 | `DEEPSEEK_API_KEY` |
| 智谱 Zhipu | `web` | 支持 | `ZHIPU_API_KEY` |
| 博查 Bocha | `web` | — | `BOCHA_API_KEY` |
| 阿里云 Alibaba | `web` | — | `DASHSCOPE_API_KEY` |
| AnySearch | `web` | — | `ANYSEARCH_API_KEY`（可选） |
| TinyFish | `web` | 支持 | `TINYFISH_API_KEY` |

阿里云还需配置工作空间的 endpoint origin（SDK 中为 `baseUrl`，CLI 中为 `SEEKAGENT_ALIBABA_BASE_URL`）。AnySearch 显式选择时支持匿名搜索。各 Provider 的能力、模式、结果条数限制及费用有所不同，请参阅 [Provider 指南](docs/providers.md)。也可以通过 `@seekagent/sdk/catalog` 在程序中读取 Provider 元数据。

## 可靠搜索：显式主备切换

选择一个主引擎并按顺序配置备用引擎。可选 Router 只在符合条件的失败发生时，按顺序尝试下一条路由。

```sh
npx @seekagent/cli search Node.js documentation \
  --provider tavily --backup tinyfish --backup exa:neural \
  --max-results 5 --timeout-ms 15000
```

TypeScript 中使用相同的路由策略：

```ts
import { SearchRouter, SeekAgent } from '@seekagent/sdk'

const router = new SearchRouter({
  client: new SeekAgent(),
  routes: [
    { provider: 'tavily' },
    { provider: 'tinyfish' },
    { engine: 'exa:neural' },
  ],
})

const response = await router.search({
  query: 'Node.js documentation',
  maxResults: 5,
  timeoutMs: 15_000,
})
console.log(response.results, response.routing)
```

- **继续切换：** 限流、可重试的服务不可用错误、超时、配额耗尽（可配置）。
- **立即停止：** 成功（包括空结果）、认证失败、无效配置或输入、能力不支持、调用方取消。
- **执行有界：** 最多八条路由，顺序执行，共享总超时预算；不重复尝试同一路由、不隐式添加备份。
- **过程透明：** `routing.attempts` 和 `routing.requestCount` 提供尝试记录和实际请求次数。

请为配置的 Provider 准备对应凭据。[主备路由指南 →](docs/routing.md)

## 在 AI Agent 或脚本中使用

直接将下面的安装 Prompt 发送给你的 AI Agent：

```text
请根据 https://github.com/yugasun/SearchSuite/blob/main/skills/seekagent/SKILL.md 中的说明为我安装 SeekAgent。将 Skill 安装到你支持的技能目录，并配置已发布的 @seekagent/cli 包。检查 Node.js 版本是否达到 24，并运行 npx @seekagent/cli providers 检查 Provider 配置。必要时引导我配置首选 Provider，不要要求我在对话中提供 API Key。最后确认 Skill 是否已就绪。
```

配置完成后：

1. 运行 `providers` 查看支持的引擎和本地凭据配置状态，使用 `auth` 获取配置指引。
2. 运行 `search`，明确指定 Provider，按需配置有序主备。
3. 对选中的结果 URL，使用 `fetch` 和一个支持正文获取的 Provider 读取网页内容。

CLI 严格校验能力，默认将标准化 JSON 写入 stdout，不包含 Provider 的 `raw` 数据；安全的警告和错误信息写入 stderr。使用 `--format text` 可获得易读文本。调用方取消会直接终止执行，不触发主备切换。

| 退出码 | 含义 |
| --- | --- |
| `0` | 成功，包括空结果 |
| `1` | 执行失败 |
| `2` | 参数或配置无效 |
| `130` / `143` | 中断 / 终止 |

[Agent 工作流 →](skills/seekagent/SKILL.md) · [输出与退出码参考 →](docs/cli.md#output-and-exit-status)

## 设计原则

![SeekAgent 架构图](docs/architecture.svg)

- **尊重 Provider 原生能力与类型安全。** 保留服务专属参数，统一公共结果，但不假设所有引擎的能力完全相同。
- **保持轻量。** SDK 使用原生 `fetch`、`AbortSignal` 和 ESM，零运行时依赖；Commander 仅存在于独立 CLI 包中。
- **显式、无状态。** 无隐藏重试、服务探测、健康状态跟踪、缓存、结果重排或多 Key 路由。主备切换是单 Provider 客户端之上的可选功能。
- **独立于框架。** 自由集成到 Agent、应用和工作流，不绑定任何 Agent 框架。

[系统架构 →](docs/architecture.md) · [技术设计 →](TECHNICAL_DESIGN.md)

## 本地开发

```text
packages/
├── sdk/       # @seekagent/sdk：Provider、客户端、Router、目录和测试
└── cli/       # @seekagent/cli：命令、输出、配置引导和测试
examples/      # 私有 workspace 示例项目
docs/          # 公开文档
skills/        # 可复用 Agent 工作流
```

使用 Node.js 24 和 pnpm 10.32.1，在仓库根目录执行：

```sh
pnpm install --frozen-lockfile
pnpm check
```

构建两个包，直接体验本地 CLI，无需发布或从 npm 安装：

```sh
pnpm build
node packages/cli/dist/cli.js --help
```

默认检查包含严格 TypeScript 检查、Lint、离线单元与契约测试、实际 npm 安装包验证。真实 API 测试独立运行，并按凭据启用。

[开发与发布指南 →](docs/development.md) · [示例代码 →](examples/README.md) · [路线图 →](docs/roadmap.md)

## 参与贡献

请参阅 [贡献指南](CONTRIBUTING.md)、[支持说明](SUPPORT.md) 和 [安全说明](SECURITY.md)。提交 Issue 或 Pull Request 时，请勿包含 API Key、认证头、`.env` 文件或未脱敏的 Provider 数据。

[MIT License](LICENSE)

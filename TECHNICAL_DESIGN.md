# SearchSuite 技术设计总览

状态：已实现，含工作区中的未发布增量

历史设计基线：v0.1.0；当前路由增量不承诺发布版本

最后更新：2026-12-01

## 1. 问题与方案

搜索服务在参数、结果结构、认证、异常、能力和计费信息上均不一致。SearchSuite 在应用与 Provider 之间增加一个纯 TypeScript 兼容层，使开发者通过同一个 npm SDK 接入和切换搜索服务。

项目源于 `dsh-web-search` 的 DeepSeek Harness 插件实践，但核心 SDK 不依赖 dsh。当前 `dsh-web-search` 已作为 SearchSuite 的消费者，继续独立维护 UI、credentials、auto/failover 和 `web_fetch`。

```text
Application / Agent / RAG / dsh-web-search
                     │
              SearchSuite.search() / fetch()
                     │
       Parse / Normalize / Capability Policy
                     │
           Explicit Lazy Registry
                     │
 Baidu / Doubao / Tavily / Exa / Serper
 DeepSeek / Zhipu / Bocha / Alibaba / AnySearch / TinyFish
                     │
              Native fetch API
```

SDK 提供统一的 Provider-first Search API、Tavily、Exa、DeepSeek、Zhipu、TinyFish 内容获取
和十一个搜索 Provider Adapter。核心 `SearchSuite` 仍显式选择单个 Provider。
可选上层 `SearchRouter` 按配置顺序执行主备路由，默认支持有界顺序 failover，
详见第 13 节。同一路由 retry、健康/配额感知策略、cost/latency/quality 路由、
搜索组合与框架插件均不在本次范围内。

## 2. v0.1 设计基线

| 主题 | 决策 |
| --- | --- |
| 产品定位 | “aisuite for Search” |
| 包名 | `searchsuite` |
| 语言 | TypeScript strict |
| 最低运行时 | Node.js 24 |
| 模块格式 | ESM only，`"type": "module"` |
| 主接口 | `await client.search({...})`、`await client.fetch({...})` |
| Provider 选择 | `provider: '<provider>'` |
| HTTP | Node 原生 `fetch` / `AbortSignal` |
| runtime dependency | 0 |
| 内置 Provider 发现 | 显式注册表 + 动态 import |
| Provider 独有参数 | Provider 感知的 `providerOptions`，同时做运行时白名单校验 |
| 原始数据 | Response、Result、Usage、Error 可保留经清理的安全 `raw` |
| 默认兼容模式 | `warn`，通过 `onWarning` 输出 |
| dsh 集成 | 不进入 v0.1；核心保持框架无关 |

`package.json` 固定 `engines.node: ">=24"`，不使用会随时间变化的“当前 LTS”作为安装条件。

## 3. 公共 API

```ts
import { SearchSuite } from 'searchsuite'

const client = new SearchSuite({
  providers: {
    tavily: { apiKey: process.env.TAVILY_API_KEY },
    serper: { apiKey: process.env.SERPER_API_KEY },
  },
  timeoutMs: 30_000,
  unsupportedParamMode: 'warn',
  onWarning: (warning) => console.warn(warning),
})

const response = await client.search({
  provider: 'tavily',
  query: 'Latest AI Agent research',
  maxResults: 10,
  includeDomains: ['arxiv.org'],
  timeRange: 'month',
  providerOptions: {
    searchDepth: 'advanced',
    includeAnswer: true,
    includeRawContent: 'markdown',
  },
  signal: AbortSignal.timeout(20_000),
})
```

TypeScript 根据 `provider` 字面量推导合法 `providerOptions` 与响应 Provider
类型。`client.fetch()` 对 Tavily 和 Exa 使用同一 Provider-first 选择方式，
不暴露 `/extract` 或 `/contents` 等上游接口名。SDK 只有异步方法，不提供
冗余 `asearch`，也不提供无资源可释放的 `close()`。

构造器默认值与约束：

- `timeoutMs` 默认 `30_000`，必须为正的有限数；
- `unsupportedParamMode` 默认 `warn`；
- `providers` 默认空配置，Provider 首次使用时再解析显式配置与环境变量；
- `fetch` 默认 `globalThis.fetch`，可注入用于测试或受控运行时；
- `onWarning` 默认不设置。

`SearchRequest`（engine）与 `ProviderSearchRequest`（provider）均支持可选
`timeoutMs`：正有限毫秒数，仅覆盖本次 core search deadline；省略时使用 client
构造值（默认 `30_000`），非法值抛 `ConfigurationError`。不扩展 core fetch timeout。
路由执行将它解释为跨候选总预算，详见第 13 节；不新增公开 timeout getter，
内部 symbol 不导出。

完整公共契约见 [API reference](docs/api-reference.md)。

## 4. Provider 默认模式与内容能力

搜索 Provider 的默认模式只在 Adapter 内部使用：

```text
baidu:web
baidu:ai

doubao:custom
doubao:global

tavily:basic
tavily:advanced
tavily:fast
tavily:ultra-fast

exa:auto
exa:keyword
exa:neural

serper:google

deepseek:web
zhipu:web
bocha:web
alibaba:web
anysearch:web
tinyfish:web
```

调用方只传 `provider: 'baidu'` 等 Provider 名称；模式通过 Provider 默认值或
语义化 `providerOptions` 选择。内容获取 Provider 为 `tavily` 和 `exa`，分别
内部映射到 Extract 和 Contents。

新增四个 Provider 只支持搜索，不增加 `fetch()` Provider。DeepSeek 使用独立
Web Search 接口；智谱使用 `/api/paas/v4/web_search`；博查使用 Web Search。
阿里云使用 DashScope 原生模型生成接口，开启联网搜索并返回来源，默认模型为
`qwen-plus`。必须显式提供工作空间所在区域的 origin `baseUrl`，不从密钥推断
区域或自动使用 OpenAI 兼容接口。`maxResults` 仅在本地裁剪来源列表，不限制
模型生成、token 消耗或检索次数，调用可能同时产生模型和搜索费用。具体选项与
上游文档见 [Provider 指南](docs/providers.md)。

AnySearch 默认使用单次 `POST /v1/search`，最多请求 10 条。未配置 `apiKey` 或
`ANYSEARCH_API_KEY` 时使用匿名额度。搜索结果可附带 `content`，不增加独立的
`fetch()` Provider。HTTP 402 映射为 `QuotaExceededError`，丢弃可能携带自动生成
凭据的响应正文。

TinyFish 默认使用 `tinyfish:web`，通过 `X-API-Key` 认证（`TINYFISH_API_KEY`）。
搜索单次 GET `https://api.search.tinyfish.ai`，本地最多保留 10 条结果；
支持手动 `page`（0–10），不自动分页。域名过滤映射为逗号分隔列表，
`timeRange` 转为分钟数（日/周/月/年按 1/7/30/365 天）；`research_paper` 不支持该参数。
内容获取单次 POST `https://api.fetch.tinyfish.ai`，默认 Markdown，支持 HTML。
`baseUrl` 与 `fetchBaseUrl` 分别覆盖两个端点。HTTP 402 映射为 `QuotaExceededError`，
丢弃响应体；单 URL 失败返回对应状态码，未提供时按错误类型映射 404/504/502。
SDK 取消和超时使用既有语义，不增加请求次数。

适配器能力映射（`content` 为声明的 capability flag，不代表独立 Fetch）：

| 公共能力 | Baidu | Doubao | Tavily | Exa | Serper | DeepSeek | Zhipu | Bocha | Alibaba | AnySearch | TinyFish |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `includeDomains` | — | — | Yes | — | — | — | — | — | — | — | Yes |
| `excludeDomains` | — | — | Yes | — | — | — | — | — | — | — | Yes |
| `timeRange` | — | — | Yes | — | — | — | — | Yes | — | — | Yes |
| `content` | — | Yes | Yes | Yes | Yes | Yes | Yes | Yes | — | Yes | — |
| score mapping | — | — | Yes | — | — | Yes | — | — | — | — | — |

Bocha 的通用 `timeRange` 映射为 `freshness`；显式 `providerOptions.freshness`
优先。智谱 Sogou 搜索会将请求条数向上取整到 10 条档位，之后仍按调用方
`maxResults` 裁剪结果。阿里云 base URL 使用工作空间区域 origin（推荐），也
支持旧共享 origin `https://dashscope.aliyuncs.com`；不要包含 `/api/v1` 路径。

## 5. 实际代码结构

```text
src/
├── index.ts
├── client.ts
├── provider.ts
├── types.ts
├── capabilities.ts
├── errors.ts
├── registry.ts
├── warnings.ts
├── internal/
│   ├── engine.ts
│   ├── http.ts
│   ├── normalize.ts
│   ├── provider-utils.ts
│   ├── redact.ts
│   └── signal.ts
└── providers/
    ├── baidu.ts
    ├── doubao.ts
    ├── tavily.ts
    ├── exa.ts
    ├── serper.ts
    ├── deepseek.ts
    ├── zhipu.ts
    ├── bocha.ts
    ├── alibaba.ts
    ├── anysearch.ts
    ├── tinyfish.ts
    └── tinyfish-fetch.ts

test/
├── helpers.ts
├── setup.ts
├── contract/
│   └── provider-contract.test.ts
├── fixtures/
│   ├── baidu.ts
│   ├── doubao.ts
│   ├── tavily.ts
│   ├── exa.ts
│   └── serper.ts
├── integration/
│   ├── baidu.live.test.ts
│   ├── doubao.live.test.ts
│   ├── tavily.live.test.ts
│   ├── exa.live.test.ts
│   ├── serper.live.test.ts
│   └── live-timeout.ts
├── typecheck/
│   └── consumer.ts
└── unit/
    ├── client.test.ts
    ├── engine.test.ts
    ├── errors.test.ts
    ├── http.test.ts
    ├── normalize.test.ts
    ├── redact.test.ts
    ├── registry.test.ts
    ├── signal.test.ts
    ├── types.test.ts
    └── providers/

examples/
├── basic-search.ts
├── switch-providers.ts
├── cancellation.ts
└── provider-options.ts
```

保持 Provider Adapter 精简。只有在至少三个 Provider 已证明存在相同需求时，才考虑抽取更复杂的共享 HTTP 抽象；当前共享层只包含小型、可测试的函数。

## 6. 请求处理链路

```text
SearchRequest<E>
    │ resolve Provider mode + combine caller/timeout signals
    ▼
explicit lazy provider factory (cached per provider)
    │ resolve config snapshot + expose capabilities
    ▼
NormalizedSearchRequest<E>
    │ normalize common input + capability policy
    ▼
provider adapter
    │ validate Provider options + map request
    ▼
injected or global fetch
    │ map HTTP / abort / timeout errors
    ▼
provider response normalization + safe raw
    │ client measures monotonic latency
    ▼
SearchResponse<E>
```

职责边界：

- Client：公共编排、signal 组合、通用输入归一化、capability 策略、Provider 获取与端到端延迟；
- Registry：显式维护 Search 与 Fetch 动态 import factory，共用私有惰性初始化函数；两类 Registry 各自缓存初始化 Promise，并发调用共享待定 Promise，失败时清除对应缓存；
- Provider：解析配置、通过共享白名单与值规则校验 Provider options、映射一次 Provider 请求、归一化响应与 Provider 限制 warning；选项规则保留在各 Adapter 内，Fetch 错误标记 `operation: 'fetch'`；
- Types：表达跨 Provider 可迁移概念，并提供 Provider 级类型推导；
- Router（可选上层，见第 13 节）：按配置顺序尝试 Provider / Engine；不得渗入 Adapter 或改变核心单次请求语义。

Fetch URL policy 统一由 `src/internal/fetch-normalize.ts` 在 Provider 初始化前执行：
解析、序列化绝对 HTTP(S) URL；DeepSeek 与 Zhipu 禁止 URL 凭据，DeepSeek 限制
序列化后的 URL 最多 8192 字符。Adapter 消费归一化 URL，不重复执行长度检查。

每次 core `SearchSuite.search()` 或 `fetch()` 最多发起一次上游 Provider 请求。
Provider、模式、取消、配置、通用参数或 `providerOptions` 校验都可能在上游
`fetch` 前失败，此时上游请求数为零。可选 Router 默认允许多个配置路由顺序 failover，
委托尝试数不超过 `maxAttempts`，实际请求数由 trace 记录；
不改变 Adapter 单次请求语义，也没有隐藏 retry 或并行组合。

## 7. 关键契约

- Provider 名统一小写并由显式 Search/Fetch Registry 验证；内部模式由
  Provider options 和 Adapter 默认值解析；
- `query.trim()` 不得为空；`maxResults` 默认 10，必须是正安全整数；
- domain 统一为小写 hostname、去重并移除尾部点，同一 domain 不得同时 include 与 exclude；
- `SearchResponse.answer` 只保存 Provider 明确返回的顶层答案，不从 snippets 拼接；
- 每个保留结果必须有非空 title 和绝对 HTTP(S) URL，缺标题时生成稳定 fallback；
- `score` 保留 Provider 本地语义，不做跨 Provider 标准化；
- `publishedAt` 只保存可靠解析后的 ISO 8601 string，原值可留在安全 `raw`；
- `raw` 使用 `unknown`，只保存 Adapter 选择的 JSON-compatible、经清理数据；
- Provider option 同时使用编译期类型与运行时白名单；
- core 不自动 retry；Router 按第 13 节分类决定是否切换至下一路由，
  不重复同一路由；`retryable` 不代表对所有错误自动切换；
- 调用方取消产生 `SearchAbortedError`，SDK deadline 产生 `SearchTimeoutError`；
  Search 与 Fetch 共用这套语义。

## 8. 配置、安全与网络

每个配置字段按以下优先级解析：

```text
显式 providers 配置 > 环境变量 > Provider 默认值
```

Provider factory 在该 Provider 首次初始化时解析配置，并由 Registry 缓存包含该配置快照的实例。之后修改环境变量或构造器配置对象不会影响已缓存实例；若初始化失败，Registry 会移除失败 Promise，使下一次搜索可以按当前配置重新初始化。SDK 本身不加载 `.env`；应用或 Node.js `--env-file` 负责把变量放入 `process.env`。

安全边界：

- 错误 message、URL、raw 与可序列化 metadata 清理已知 API key、token、secret 与 authorization 数据；
- SDK 不默认记录 query 或 response body；
- Provider option 使用运行时白名单；
- timeout 和调用方 signal 同时生效，先发生者决定错误类型；
- redaction 不能替代数据分级，应用在日志或转发 `raw` 前仍需复核。

## 9. 构建、测试与发布检查

项目使用 pnpm 10.32.1、TypeScript strict、tsdown、Vitest 与 Oxlint。

默认 `pnpm test` 只运行 `test/unit` 与 `test/contract`，不得访问网络或消耗 Provider credits。`pnpm test:live` 只用于显式、凭据门控的真实集成检查。构建输出为 Node.js 24 ESM、`.d.ts` 与 source map；发布包只包含 ESM、声明和必要元数据，不包含 source map，并保持零 runtime dependency。

当前 GitHub Actions 在 Node.js 24.x 与 Node Current 上实际执行：

1. `pnpm install --frozen-lockfile`
2. `pnpm typecheck`
3. `pnpm lint`
4. `pnpm test`
5. `pnpm build`
6. `pnpm exec publint`

CI 不运行 Live Test，也不创建 tarball。以下是发布前手工检查：

- `pnpm pack` 并检查 tarball 文件清单；
- 在干净 Node.js 24 ESM consumer 中安装 tarball 并导入；
- 在干净 TypeScript consumer 中验证声明路径与 Provider/options 推导；
- 发布后从 npm registry 安装并验证实际产物。

详见 [Development](docs/development.md)。

## 10. v0.1 状态与完成定义

- [x] `searchsuite` 本地包可构建为 Node.js 24+ 纯 ESM 产物；
- [x] `SearchSuite.search()` 的 Provider/options 类型推导与兼容 engine 入口已实现；
- [x] `SearchSuite.fetch()` 与 Tavily、Exa、DeepSeek、Zhipu、TinyFish 内容 Provider 已实现；
- [x] DeepSeek fetch URL credential and 8192-character boundary validation is implemented;
- [x] Zhipu Reader maps only documented request options; Bocha and Alibaba have no independent fetch adapter.
- [x] Baidu、Doubao、Tavily、Exa、Serper、DeepSeek、Zhipu、Bocha、Alibaba、AnySearch、TinyFish 通过显式 Registry 惰性加载；
- [x] 统一请求、answer、result、usage、capability、warning 与异常契约；
- [x] 支持显式配置、环境变量、注入 fetch 与 AbortSignal；
- [x] Response、Result、Usage 与 Error 可保留安全 `raw`；
- [x] Unit、Contract、类型与凭据门控 Live Test 已提供；
- [x] ESM、类型声明、source map 构建与 publint 检查已提供；
- [x] README、示例、能力矩阵与 MIT License 已提供；
- [x] core 不含 retry/fallback 或框架插件；可选 Router 及有界顺序 failover 见第 13 节；
- [x] 完成公开文档与社区文件的最终复核；
- [x] 在干净 Node.js 24 环境完成 tarball ESM 与声明 smoke test；
- [x] 发布 `searchsuite` 到 npm，并验证 registry 安装产物。
- [x] 导出与 dsh-web 结构兼容的 `WebFetchProvider` 网络内容获取契约；
- [x] 保持内容获取 Provider 选择、fallback 与 DSH `web_fetch` 路由在集成层。

上述清单记录 SDK 基线；第 13 节描述工作区路由增量，不承诺其发布版本或日期。

## 11. 变更控制

修改 Provider API、公共类型、默认模式、取消语义或请求次数时，必须同步：

- 更新单元、contract 与类型测试；
- 更新本文件与对应公开指南；
- 更新 Provider 行为时同时更新 capability matrix 与回归 fixture。

本地规划、设计过程与架构决策笔记不纳入版本控制，也不作为公开契约来源。

## 12. 公开文档导航

- [Getting started](docs/getting-started.md)
- [Providers](docs/providers.md)
- [API reference](docs/api-reference.md)
- [Development](docs/development.md)
- [Architecture](docs/architecture.md)
- [Roadmap](docs/roadmap.md)
- [Ordered search failover](docs/routing.md)

## 13. 可选搜索路由与顺序 failover

新增 `SearchRouter`、`SearchRouterOptions`、`SearchRoute`、
`RoutedSearchRequest`、`SearchRouteDecision`、`RoutedSearchResponse`、
`SearchExecutionOptions`、`RouteAttempt` 与 `SearchRoutingError`，作为核心 SDK 之上的可选层。
本节扩展历史 v0.1 排除 Router 的基线，原有 Provider-first 和 Engine API 保持不变。

- 配置 1–8 个路由，按数组顺序尝试主路由及备用路由。每个路由显式选择 Provider 或 Engine，
  `providerOptions` 保持目标感知类型；Provider 模式在构造时解析，配置创建快照。
- `id` 可省略，按数组位置生成 `route-1`、`route-2` 等；所有 ID（含自动生成的 ID）须唯一。
  每个 routeId 最多尝试一次，不同 routeId 可使用同一 Provider / Engine。
- 不提供查询意图推断、条件规则、启用标记或路由预览 API。`search(request)` 仅接收通用搜索参数，
  Provider / Engine 与 providerOptions 由路由配置决定。
- 配置多个路由默认开启顺序 failover；不要求传入 `execution`。所有路由尝试均执行严格能力校验，
  不受 client 的 `unsupportedParamMode` 影响；能力不支持即停止，且该次尝试不发请求。

| `SearchExecutionOptions` | 默认 | 约束 |
| --- | --- | --- |
| `maxAttempts` | 路由数量 | 1–8 的整数，包含首次委托；1 禁用备用路由 |
| `perAttemptTimeoutMs` | 剩余总预算 / 剩余允许尝试次数 | 正有限毫秒数，受剩余总预算约束 |
| `failoverOnQuota` | `true` | boolean，false 时配额耗尽即停止 |

总预算为 `request.timeoutMs ?? client timeout`。默认每次尝试的超时为剩余总预算除以剩余允许
尝试次数；显式 `execution.perAttemptTimeoutMs` 时，取该值与剩余总预算的最小值。
例如默认总预算 30 秒且配置两个路由，主路由最多使用 15 秒，若提前失败，备用路由可使用全部剩余预算。
client timeout 通过私有 symbol 复用，不新增公开 getter 或导出 symbol。取消为协作式，Adapter 与
注入 fetch 必须遵守 signal；Router 等待本次结束，不 race 或遗留请求，不重叠尝试，
即使当前调用忽略 abort，总预算耗尽后也不再启动下一路由。

| 结果 | 是否允许切换（需剩余路由、次数与总预算） |
| --- | --- |
| 成功（包括空结果） | 否 |
| `RateLimitError`（429） | 是 |
| retryable `ProviderUnavailableError`（网络/5xx） | 是 |
| `SearchTimeoutError`（含单次超时） | 是；总预算耗尽时停止 |
| `QuotaExceededError` | 是，除非 `failoverOnQuota: false` |
| 认证、无效请求/配置/Engine、能力或路由错误 | 否 |
| caller abort | 否，`SearchAbortedError` |

- 成功即返回；路由或次数耗尽时抛最后错误。无 sleep、退避、同路由 retry、并行请求。
  总 deadline 耗尽抛 `SearchTimeoutError`；caller 取消为 `SearchAbortedError`。
- 所有路由响应均包含 `routing`，包括 routeId、provider、engine、attempts、requestCount。
  `routing.attempts` 按委托顺序记录 routeId、provider、engine、latencyMs、
  `outcome: 'success' | 'error'`、可选 errorCode、requestCount。计数为实际 fetch 调用；
  fetch 前校验失败仍消耗一次委托尝试，但 requestCount 为 0。
  顶层 `routing.requestCount` 汇总实际调用；成功 routing 指向成功路由，响应 latency
  仍为成功委托的耗时。
- 委托 SDK 错误保留原 class/context，附加 `.routing` trace，`toJSON()` 安全序列化；
  总预算耗尽时产生 `SearchTimeoutError`。构造配置错误为 `ConfigurationError`；路由输入无效为
  `SearchRoutingError`（`SEARCH_ROUTING_ERROR`，operation 为 search，retryable 为 false）。
  预先取消的 signal 产生 `SearchAbortedError`；路由选择前的错误可能没有 trace。
- 未实现 policies、健康跟踪、凭据探测、quota-aware selection、multi-key、
  cost/latency/quality 路由、结果融合、重排或缓存。

使用和错误边界见 [Ordered search failover](docs/routing.md)。
- [Documentation index](docs/README.md)

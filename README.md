# 美橙互联·AI管家（CNDNS Resource Assistant）

[![Project ID](https://img.shields.io/badge/project-cndns--resource--assistant-0B5FFF)](https://github.com/cndnsdev/cndns-resource-assistant)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![MCP](https://img.shields.io/badge/interface-MCP%20stdio-6B46C1)](https://github.com/cndnsdev/cndns-resource-assistant)
[![AI Generated](https://img.shields.io/badge/content-AI%20generated-7C3AED)](https://github.com/cndnsdev/cndns-resource-assistant)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

面向 AI 智能体的美橙互联开放平台资源调用项目。项目提供两个相互独立、可单独安装的交付物：**CNDNS Resource Skill** 与 **CNDNS Resource MCP**，用于发现、查询并安全调用美橙互联开放平台 API。

> [!IMPORTANT]
> 本项目所有任务均由 AI 自动生成或发布管理。如有与实际业务、官方规则、产品状态、接口参数或返回结果存在出入的地方，均由美橙互联官方拥有解释权，并以美橙互联官网及开放平台的正式信息为准。

> [!WARNING]
> 目前美橙互联开放平台仅针对非直接客户等级的用户使用，后续将根据实际情况逐步开放所有用户的使用。实际开放范围、准入资格和服务能力以美橙互联官方说明为准。

## 项目信息

| 项目 | 内容 |
| --- | --- |
| 项目 ID | `cndns-resource-assistant` |
| 中文名称 | 美橙互联·AI管家 |
| 英文名称 | CNDNS Resource Assistant |
| Skill 名称 / 安装 ID | `cndns-resource-skill` |
| MCP 名称 / 安装 ID | `cndns-resource-mcp` |
| 项目开发者 | 美橙互联（CNDNS） |
| 静态项目文档与下载页 | [index.html](index.html) |
| GitHub 仓库 | [cndnsdev/cndns-resource-assistant](https://github.com/cndnsdev/cndns-resource-assistant) |
| 美橙互联官网 | [https://www.cndns.com](https://www.cndns.com) |
| 美橙互联开放平台 | [https://open.cndns.com](https://open.cndns.com) |

## 关于美橙互联

美橙互联（CNDNS）通过官方网站提供互联网基础产品与云服务。美橙互联开放平台 `https://open.cndns.com/` 提供 API 文档，覆盖域名、DNS 解析、虚拟主机、建站服务、企业邮局、数据库、云服务器、SSL、CDN、短信与 EDM 等产品能力。

本项目只是对开放平台公开接口文档的智能体适配层，不替代美橙互联官网、控制台、API 管理处或官方客户服务。

- 官方网站：[https://www.cndns.com](https://www.cndns.com)
- 开放平台：[https://open.cndns.com](https://open.cndns.com)
- GitHub 仓库：[https://github.com/cndnsdev/cndns-resource-assistant](https://github.com/cndnsdev/cndns-resource-assistant)

## 功能用途

本项目将美橙互联开放平台文档整理为可供 Skill 和 MCP 客户端直接使用的资源目录与调用服务。

| 能力 | 说明 |
| --- | --- |
| 接口发现 | 按中文、英文关键词或产品分类搜索 361 条接口文档 |
| 参数核对 | 查看请求参数、文档必填提示、条件说明、返回码、请求示例、响应示例和备注 |
| 完整资源目录 | 覆盖 26 个分类、359 个可调用端点 |
| 自动鉴权 | 按美橙规则生成 `otime` 与 `checksum`，默认通过 POST 表单提交 |
| 按需询问凭据 | 缺少凭据时通过 MCP `elicitation` 或标准化 `AUTH_REQUIRED` 响应询问使用者 |
| 安全调用 | 仅允许调用离线目录中的 endpoint，不跟随重定向 |
| 写入保护 | 新增、修改、删除、购买、续费、升级、重启、改密等操作必须获得使用者明确确认 |
| 双形态交付 | Skill 可不依赖 MCP 独立运行；MCP 也可不依赖 Skill 独立运行 |
| 目录更新 | 提供脚本重新抓取并生成接口目录 |

典型用途包括：

- 查询域名信息、DNS 服务器和解析记录；
- 管理域名解析、联系人、域名转入和实名资料；
- 查询虚拟主机、数据库、企业邮局、CDN、云主机等产品；
- 查询价格、订单、续费、升级、状态和日志；
- 在用户明确确认后执行解析变更、产品续费、升级、重启或删除等操作；
- 为第三方智能体提供统一的美橙互联开放平台工具能力。

## 仓库结构

```text
cndns-resource-assistant/
├─ index.html                     # 静态项目文档与整包下载页
├─ README.md
├─ LICENSE                       # Apache License 2.0
├─ NOTICE                        # 项目归属与商标边界声明
├─ install-skill.ps1              # Windows Skill 安装脚本
├─ install-skill.sh               # Linux / macOS Skill 安装脚本
├─ done.md                        # 交付摘要
├─ skill/
│  └─ cndns-resource-skill/       # 独立 Skill
│     ├─ SKILL.md
│     ├─ LICENSE
│     ├─ NOTICE
│     ├─ agents/openai.yaml
│     ├─ scripts/
│     │  └─ cndns_resource_skill.mjs
│     └─ references/
│        ├─ api-catalog.json
│        ├─ authentication.md
│        └─ operations.md
└─ mcp-server/                    # 独立 MCP npm 包，名称为 cndns-resource-mcp
   ├─ package.json
   ├─ README.md
   ├─ LICENSE
   ├─ NOTICE
   ├─ install.ps1
   ├─ install.sh
   ├─ mcp-config.example.json
   ├─ bin/cndns-resource-mcp.mjs
   ├─ src/
   ├─ data/api-catalog.json
   ├─ examples/
   ├─ scripts/refresh-catalog.mjs
   └─ test/mcp.test.mjs
```

`skill/cndns-resource-skill` 与 `mcp-server` 均包含自己的完整接口目录，不互相依赖。

## 使用前必须准备的信息

通过 Skill 或 MCP 使用美橙互联开放平台功能前，使用者需要满足以下条件：

1. 已在美橙互联官网注册用户；
2. 已在 API 管理处配置允许调用接口的授权 IP 地址；
3. 已获得并配置接口认证密码；
4. 已确认与美橙账号关联的用户邮箱信息。

本项目使用以下三项凭据计算请求校验串：

| 信息 | 环境变量 | 说明 |
| --- | --- | --- |
| API 用户名 | `CNDNS_RESOURCE_USERNAME` | 美橙注册账号或 API 管理处显示的账号 |
| API 认证密码 | `CNDNS_RESOURCE_API_PASSWORD` | API 管理处设置的接口密码，**不是网站登录密码** |
| 用户邮箱 | `CNDNS_RESOURCE_EMAIL` | 美橙账号中配置并用于 API 校验的邮箱 |

校验串规则：

```text
checksum = md5(username + md5(apiPassword) + otime + email)
```

- `otime` 为 17 位北京时间：`yyyyMMddHHmmssSSS`；
- `md5` 结果为小写十六进制；
- 项目会在每次请求前重新生成 `otime` 和 `checksum`；
- 调用方公网出口 IP 必须位于美橙 API 管理处配置的白名单中。

> [!NOTE]
> Skill 与 MCP 均不会内置任何真实凭据。MCP 服务不会将运行期询问到的凭据写入磁盘；如通过 MCP 客户端的 `env` 配置凭据，该持久化行为由对应客户端负责。

## 环境要求

- Node.js 18 或更高版本；
- 支持 `SKILL.md` 的智能体客户端，或支持 stdio MCP 的客户端；
- 能访问 `https://api.cndns.com` 及开放平台文档站；
- 已开通并获授权的美橙互联开放平台 API 账号。

本项目无第三方 npm 运行依赖。

## 获取项目

```bash
git clone https://github.com/cndnsdev/cndns-resource-assistant.git
cd cndns-resource-assistant
```

后续安装命令均以仓库根目录或文档明确说明的目录作为当前目录。

## 安装和使用 Skill

### 方式一：使用安装脚本

#### Windows PowerShell

```powershell
powershell -ExecutionPolicy Bypass -File ".\install-skill.ps1" `
  -TargetDir "$env:USERPROFILE\.codex\skills\cndns-resource-skill"
```

`-TargetDir` 必须是以 `cndns-resource-skill` 结尾的精确 Skill 目录。其他支持 `SKILL.md` 的客户端，只需把 `-TargetDir` 指向该客户端的技能目录。

#### Linux / macOS

```bash
chmod +x ./install-skill.sh
./install-skill.sh "$HOME/.codex/skills/cndns-resource-skill"
```

### 方式二：手动安装

将整个 `skill/cndns-resource-skill` 目录复制到智能体客户端的技能目录，并确保目录名保持为：

```text
cndns-resource-skill
```

客户端读取 `SKILL.md` 后，可通过以下方式调用：

```text
使用 $cndns-resource-skill 查询域名 example.com 的 DNS 解析记录。
```

也可以直接使用独立 CLI：

```powershell
Set-Location ".\skill\cndns-resource-skill"
node ".\scripts\cndns_resource_skill.mjs" categories
node ".\scripts\cndns_resource_skill.mjs" search "解析列表" --category "域名"
node ".\scripts\cndns_resource_skill.mjs" show 55
```

Skill CLI 读取与 MCP 相同的 `CNDNS_RESOURCE_*` 环境变量。若缺少凭据，它会返回 `AUTH_REQUIRED` 和缺少的环境变量名，智能体应据此向使用者询问。

## 安装和使用 MCP

MCP 包名、可执行命令、默认安装目录名称和推荐 MCP 配置键均为：

```text
cndns-resource-mcp
```

### Windows 安装脚本

在 `mcp-server` 目录执行：

```powershell
powershell -ExecutionPolicy Bypass -File ".\install.ps1"
```

默认安装到：

```text
%LOCALAPPDATA%\Programs\cndns-resource-mcp
```

安装脚本会复制服务、执行 Node 语法检查，并生成当前机器可直接使用的配置：

```text
%LOCALAPPDATA%\Programs\cndns-resource-mcp\cndns-resource-mcp.generated.json
```

如需把 MCP 配置合并到已有的标准 `mcpServers` JSON 文件，可执行：

```powershell
powershell -ExecutionPolicy Bypass -File ".\install.ps1" `
  -ClientConfigPath "<客户端的标准 JSON 配置文件>"
```

脚本会在修改前创建时间戳备份。不同客户端的配置位置和格式不同，只应把参数指向明确的客户端配置文件。

### Linux / macOS 安装脚本

在 `mcp-server` 目录执行：

```bash
chmod +x ./install.sh
./install.sh
```

默认安装到：

```text
$HOME/.local/share/cndns-resource-mcp
```

也可合并到标准 `mcpServers` JSON 配置：

```bash
./install.sh "$HOME/.local/share/cndns-resource-mcp" "$HOME/.config/example-agent/mcp.json"
```

### 作为 npm 包安装

在 `mcp-server` 目录执行：

```bash
npm install -g .
```

安装后可使用：

```text
cndns-resource-mcp
```

或在 `mcp-server` 目录直接运行：

```bash
node ./bin/cndns-resource-mcp.mjs
```

### 手动配置

标准 `mcpServers` JSON 客户端可使用 [mcp-server/mcp-config.example.json](mcp-server/mcp-config.example.json)。示例中的相对路径以 `mcp-server` 目录为基准：

```json
{
  "mcpServers": {
    "cndns-resource-mcp": {
      "command": "node",
      "args": [
        "bin/cndns-resource-mcp.mjs"
      ],
      "env": {}
    }
  }
}
```

如果客户端不从 `mcp-server` 目录解析相对路径，建议运行安装脚本并使用生成的配置；也可以按客户端支持的方式把入口解析为实际仓库路径。

更多客户端格式：

- VS Code `.vscode/mcp.json`：[mcp-server/examples/vscode-mcp.json](mcp-server/examples/vscode-mcp.json)
- Codex TOML：[mcp-server/examples/codex-config.toml](mcp-server/examples/codex-config.toml)
- Claude Desktop / Cursor / Cline：[mcp-server/examples/claude-desktop-cursor-cline.json](mcp-server/examples/claude-desktop-cursor-cline.json)

### 通过环境变量提供凭据

可在 MCP 客户端的 `env` 中设置：

```json
{
  "env": {
    "CNDNS_RESOURCE_USERNAME": "<your-api-username>",
    "CNDNS_RESOURCE_API_PASSWORD": "<your-api-management-password>",
    "CNDNS_RESOURCE_EMAIL": "<your-account-email>"
  }
}
```

保留空 `env` 时，服务会在首次需要鉴权时询问使用者：

- 客户端支持 MCP `elicitation`：直接发起表单询问；
- 客户端不支持 `elicitation`：工具返回 `AUTH_REQUIRED`，由智能体询问后再调用 `cndns_resource_configure_credentials`。

### MCP 工具

| 工具 | 用途 |
| --- | --- |
| `cndns_resource_list_categories` | 列出 26 个产品分类与接口数量 |
| `cndns_resource_search_apis` | 按关键词或分类搜索接口 |
| `cndns_resource_get_api` | 查看参数、返回码、示例、备注和风险类型 |
| `cndns_resource_call_api` | 调用目录中的接口；写入型接口需 `confirmed=true` |
| `cndns_resource_auth_status` | 查看凭据是否完整，不返回秘密 |
| `cndns_resource_configure_credentials` | 在当前服务进程内存中设置凭据 |
| `cndns_resource_clear_credentials` | 清除当前进程内存中的凭据 |
| `cndns_resource_verify_credentials` | 调用 `/checkapi.aspx` 验证凭据、IP 和权限 |

## 使用示例

### 查询类操作

Skill 提示词：

```text
使用 $cndns-resource-skill 先查看“解析列表”接口的参数，然后查询 example.com 的解析记录。
```

MCP 客户端提示词：

```text
先用 cndns_resource_search_apis 和 cndns_resource_get_api 核对“解析列表”，
确认参数后调用该接口查询 example.com。
```

直接使用 Skill CLI：

```powershell
Set-Location ".\skill\cndns-resource-skill"
node ".\scripts\cndns_resource_skill.mjs" call 55 `
  --params '{"domainname":"example.com"}'
```

### 写入类操作

新增 DNS 解析、修改密码、续费、购买、删除、重启等接口被视为 `write` 操作。调用方必须先向使用者说明：

- 接口名称与 endpoint；
- 域名、产品或订单目标；
- 关键业务参数；
- 可能产生的费用和业务影响；
- 不可逆、停机、DNS 生效延迟等风险。

获得使用者明确确认后才可传 `confirmed=true` 或添加 `--confirmed`。

```powershell
Set-Location ".\skill\cndns-resource-skill"
node ".\scripts\cndns_resource_skill.mjs" call 56 `
  --params '{"domainname":"example.com","rec_item":"www","rec_type":"A","rec_level":"10","rec_value":"127.0.0.1","rec_ttl":"28800"}' `
  --confirmed
```

> [!CAUTION]
> 购买、续费、升级、删除、重启、改密、提交实名资料等操作可能影响真实生产资源或产生费用。AI 不得把未经确认的猜测当作使用者授权。

## 鉴权与安全设计

- 凭据只通过环境变量、MCP 内存配置或支持 `elicitation` 的客户端表单传递；
- Skill 与 MCP 均不内置、不打印完整凭据、不把校验串写入文档或日志；
- 鉴权接口默认使用 `POST application/x-www-form-urlencoded`，避免校验串进入 URL；
- MCP 调用只允许使用目录中已有的 endpoint，不接受任意 URL；
- HTTP 重定向默认阻止，避免凭据被转发到非目录来源；
- 会话内响应的 `matchedResultCodes` 会匹配接口文档中的业务返回码；
- 写入型操作具有独立确认门槛；
- `cndns_resource_clear_credentials` 可清除 MCP 进程内存凭据，但不会修改客户端 `env` 配置。

## 测试

在 `mcp-server` 目录执行：

```bash
npm test
```

测试使用本地模拟 API 服务，不会请求真实美橙账号，覆盖：

- MCP 初始化与工具发现；
- 接口搜索与参数读取；
- 缺少凭据时的 `AUTH_REQUIRED`；
- MCP `elicitation` 凭据询问；
- 校验串和 17 位北京时间格式；
- POST 表单鉴权请求；
- 写入操作确认拦截；
- 凭据内存状态与验证流程。

Skill CLI 也提供与 MCP 等价的独立实现，并支持通过 `CNDNS_RESOURCE_BASE_URL` 指向本地模拟服务进行测试。

## 更新接口目录

在 `mcp-server` 目录执行：

```bash
npm run refresh-catalog
```

脚本会重新读取 `https://open.cndns.com/` 的分类与接口文档并生成：

```text
mcp-server/data/api-catalog.json
```

Skill 内嵌目录位于：

```text
skill/cndns-resource-skill/references/api-catalog.json
```

维护发布版本时，应确认两份目录来自同一批次并保持内容一致。

当前目录统计：

| 项目 | 数量 |
| --- | --- |
| 接口文档 | 361 |
| 产品分类 | 26 |
| 可调用端点 | 359 |
| 鉴权接口 | 358 |
| 公开接口 | 1 |
| 保守分类为只读的接口 | 140 |
| 保守分类为写入的接口 | 219 |

> [!NOTE]
> 只读/写入分类是根据标题和 endpoint 语义做出的保守判断，不构成官方权限说明。条件必填、枚举、业务限制和最终行为必须以接口文档、开放平台规则及实际返回为准。

## 环境变量

| 环境变量 | 适用对象 | 必填 | 说明 |
| --- | --- | --- | --- |
| `CNDNS_RESOURCE_USERNAME` | Skill / MCP | 鉴权接口必填 | 美橙注册账号或 API 用户名 |
| `CNDNS_RESOURCE_API_PASSWORD` | Skill / MCP | 鉴权接口必填 | API 管理处设置的接口密码 |
| `CNDNS_RESOURCE_EMAIL` | Skill / MCP | 鉴权接口必填 | 账号中用于校验串的邮箱 |
| `CNDNS_RESOURCE_BASE_URL` | Skill / MCP | 否 | 覆盖默认 `https://api.cndns.com`，用于代理或模拟测试 |
| `CNDNS_RESOURCE_MAX_RESPONSE_CHARS` | Skill / MCP | 否 | 响应内容最大返回字符数，默认 `200000` |

## 常见问题

### 为什么提示 `AUTH_REQUIRED`

当前进程没有完整的 API 用户名、API 认证密码和用户邮箱。应按提示向使用者询问并配置，不要重复发起无效请求。

### 为什么返回 `10001`

调用方出口 IP 不在 API 管理处配置的授权 IP 列表中。需要由使用者在美橙 API 管理处更新白名单。

### 为什么返回 `10008`

校验串错误。重点核对：

- 三项凭据是否对应同一个美橙账号；
- 使用的是 API 认证密码而不是网站登录密码；
- 邮箱是否与美橙账号配置完全一致；
- 本机时间是否准确；
- `otime` 是否为 17 位北京时间。

### 为什么工具返回 `CONFIRMATION_REQUIRED`

所选接口被保守分类为写入型操作。需要先向使用者说明目标、参数、费用和影响，取得明确确认后再重试。

### 为什么目录中的部分字段标为“非必填”，调用仍提示缺少参数

目录中的 `required` 主要由文档文字提示推导。部分接口使用二选一、按产品类型必填或动态必填规则，应结合 `parameterTables`、`notes` 和官方错误信息判断。

### MCP 客户端无法解析相对入口路径

先运行 Windows 或 Linux/macOS 安装脚本，使用生成的 `cndns-resource-mcp.generated.json` 配置，或按客户端要求配置仓库中的 MCP 入口。

## 官方信息与免责声明

- 美橙互联官网：[https://www.cndns.com](https://www.cndns.com)
- 美橙互联开放平台：[https://open.cndns.com](https://open.cndns.com)
- GitHub 仓库：[https://github.com/cndnsdev/cndns-resource-assistant](https://github.com/cndnsdev/cndns-resource-assistant)
- 项目开发者：美橙互联（CNDNS）

美橙互联开放平台目前仅面向非直接客户等级的用户使用，后续开放范围以官方实际情况为准。本项目所有任务均由 AI 自动生成或发布管理，项目中的接口整理、示例、说明和自动化判断不构成官方承诺。如有与实际业务存在出入的地方，均由美橙互联官方拥有解释权，并以美橙互联官网、控制台、API 管理处和开放平台的正式信息为准。

## 许可证

本项目采用 [Apache License 2.0](LICENSE)。

Copyright 2026 美橙互联（CNDNS）

Apache-2.0 允许商业使用、修改、再分发和闭源集成，但要求保留版权、许可证及相关声明，并包含明确的专利授权和商标权保留条款。

许可证仅覆盖本仓库中的代码、Skill、MCP 配置和项目文档，不授予美橙互联、CNDNS 名称、商标、Logo 或品牌标识的使用权，也不改变美橙互联官网、控制台、API 管理处和开放平台的准入条件、服务规则或使用条款。开放平台 API 的实际使用仍以美橙互联官方正式信息为准。

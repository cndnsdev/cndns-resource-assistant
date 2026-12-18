# CNDNS Resource MCP

![Package](https://img.shields.io/badge/npm%20package-cndns--resource--mcp-0B5FFF)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Project](https://img.shields.io/badge/project-cndns--resource--assistant-blue)](https://github.com/cndnsdev/cndns-resource-assistant)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

`cndns-resource-mcp` 是 **美橙互联·AI管家（CNDNS Resource Assistant）** 的独立 MCP stdio 服务。它不依赖 Skill，可单独为支持 MCP 的智能体提供美橙互联开放平台接口发现、鉴权和调用能力。

项目的完整介绍、使用前准备、平台限制、Skill 安装方法和 GitHub 使用说明见仓库根目录的 [README](../README.md)。

> [!IMPORTANT]
> 本项目所有任务均由 AI 自动生成或发布管理。如有与实际业务存在出入的地方，均由美橙互联官方拥有解释权，并以美橙互联官网及开放平台正式信息为准。

## 能力

- 离线收录 `https://open.cndns.com/` 的 361 条文档、26 个分类、359 个可调用端点；
- 搜索接口并查看参数、返回码、请求示例、响应示例和备注；
- 自动计算 `otime` 与 `checksum`；
- 鉴权接口默认使用 POST 表单，不把校验串放入 URL；
- 凭据缺失时使用 MCP `elicitation` 询问，或返回 `AUTH_REQUIRED`；
- 写入、删除、购买、续费、重启、改密等接口必须明确确认；
- 仅调用目录中的 endpoint，不跟随重定向，不记录秘密；
- 无第三方 npm 运行依赖，只需 Node.js 18+。

## 安装

### Windows PowerShell

在 `mcp-server` 目录执行：

```powershell
powershell -ExecutionPolicy Bypass -File ".\install.ps1"
```

默认安装目录：

```text
%LOCALAPPDATA%\Programs\cndns-resource-mcp
```

生成的配置文件：

```text
%LOCALAPPDATA%\Programs\cndns-resource-mcp\cndns-resource-mcp.generated.json
```

合并到已有的标准 `mcpServers` JSON 配置：

```powershell
powershell -ExecutionPolicy Bypass -File ".\install.ps1" `
  -ClientConfigPath "<标准 JSON 客户端配置文件>"
```

安装脚本会在修改前创建时间戳备份。

### Linux / macOS

```bash
chmod +x ./install.sh
./install.sh
```

或同时合并到标准 `mcpServers` JSON 配置：

```bash
./install.sh "$HOME/.local/share/cndns-resource-mcp" "$HOME/.config/example-agent/mcp.json"
```

### 本地 npm 安装

```bash
npm install -g .
cndns-resource-mcp
```

也可以不全局安装：

```bash
node ./bin/cndns-resource-mcp.mjs
```

## 客户端配置

标准 `mcpServers` JSON 示例：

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

示例中的相对路径以 `mcp-server` 目录为基准。若客户端不解析相对入口，请使用安装脚本生成的机器配置。

更多格式：

- [examples/claude-desktop-cursor-cline.json](examples/claude-desktop-cursor-cline.json)
- [examples/vscode-mcp.json](examples/vscode-mcp.json)
- [examples/codex-config.toml](examples/codex-config.toml)

## 凭据

凭据可由客户端 `env` 提供：

```json
{
  "env": {
    "CNDNS_RESOURCE_USERNAME": "<your-api-username>",
    "CNDNS_RESOURCE_API_PASSWORD": "<your-api-management-password>",
    "CNDNS_RESOURCE_EMAIL": "<your-account-email>"
  }
}
```

`CNDNS_RESOURCE_API_PASSWORD` 是美橙 API 管理处设置的接口认证密码，不是网站登录密码。调用方出口 IP 还必须加入 API 管理处授权 IP 列表。

也可以保留空 `env`，让服务在首次需要鉴权时询问凭据。运行期凭据只保存在当前进程内存中，不写入磁盘。

## MCP 工具

| 工具 | 用途 |
| --- | --- |
| `cndns_resource_list_categories` | 列出产品分类与接口数量 |
| `cndns_resource_search_apis` | 按关键词或分类搜索接口 |
| `cndns_resource_get_api` | 查看参数、返回码、示例、备注和风险 |
| `cndns_resource_call_api` | 调用目录中的 endpoint；写入型接口需 `confirmed=true` |
| `cndns_resource_auth_status` | 查看凭据是否完整，不返回秘密 |
| `cndns_resource_configure_credentials` | 在当前进程内存设置凭据 |
| `cndns_resource_clear_credentials` | 清除当前进程内存凭据 |
| `cndns_resource_verify_credentials` | 调用 `/checkapi.aspx` 验证凭据、IP 和权限 |

## 环境变量

| 环境变量 | 必填 | 说明 |
| --- | --- | --- |
| `CNDNS_RESOURCE_USERNAME` | 鉴权接口必填 | API 用户名 |
| `CNDNS_RESOURCE_API_PASSWORD` | 鉴权接口必填 | API 管理处设置的接口认证密码 |
| `CNDNS_RESOURCE_EMAIL` | 鉴权接口必填 | 美橙账号中用于 API 校验的邮箱 |
| `CNDNS_RESOURCE_BASE_URL` | 否 | 覆盖默认 `https://api.cndns.com` |
| `CNDNS_RESOURCE_MAX_RESPONSE_CHARS` | 否 | 响应最大字符数，默认 `200000` |

## 测试与刷新目录

```bash
npm test
npm run refresh-catalog
```

测试使用本地模拟 HTTP 服务，不会请求真实美橙账号。刷新脚本会实时读取 `https://open.cndns.com/` 并重建 `data/api-catalog.json`。

## 平台与免责声明

目前美橙互联开放平台仅针对非直接客户等级的用户使用，后续将根据实际情况逐步开放所有用户的使用。实际开放范围以美橙互联官方说明为准。

本项目所有任务均由 AI 自动生成或发布管理。如有与实际业务存在出入的地方，均由美橙互联官方拥有解释权，并以美橙互联官网及开放平台正式信息为准。

- 美橙互联官网：[https://www.cndns.com](https://www.cndns.com)
- 美橙互联开放平台：[https://open.cndns.com](https://open.cndns.com)
- GitHub 仓库：[https://github.com/cndnsdev/cndns-resource-assistant](https://github.com/cndnsdev/cndns-resource-assistant)

## 许可证

本包采用 [Apache License 2.0](LICENSE)。Copyright 2026 美橙互联（CNDNS）。

许可证不授予美橙互联或 CNDNS 商标、名称和品牌标识的使用权，也不改变美橙互联开放平台的服务规则。

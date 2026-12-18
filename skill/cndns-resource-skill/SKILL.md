---
name: cndns-resource-skill
description: 美橙互联·AI管家的独立 Skill，通过美橙科技 CNDNS Open API 查询或管理域名与 DNS、虚拟主机、数据库、企业邮局、SSL、CDN、短信、云服务器等资源。用户提到美橙 API、open.cndns.com、CNDNS、美橙域名解析、橙云主机或相关产品接口时使用。自带完整离线接口目录、参数查询、校验串鉴权、写入确认与 HTTP 调用脚本，不依赖 MCP 才能运行。
metadata:
  short-description: 美橙互联开放 API 离线目录、鉴权与资源调用
  project-id: cndns-resource-assistant
  developer: 美橙互联（CNDNS）
---

# 美橙互联·AI管家：CNDNS Resource Skill

使用本 Skill 自带的脚本完成接口发现、参数核对和调用。目录收录 `https://open.cndns.com/` 的 361 条文档、26 个分类和 359 个可调用端点。

项目：`cndns-resource-assistant`；开发者：美橙互联（CNDNS）。美橙互联开放平台目前仅面向非直接客户等级的用户，后续开放范围以美橙互联官方说明为准。本项目内容由 AI 自动生成或发布管理，实际业务规则以美橙互联官网及开放平台为准。

## 资源

- `scripts/cndns_resource_skill.mjs`：独立 CLI，负责搜索、查看参数、计算校验串和发送 HTTP 请求。
- `references/api-catalog.json`：离线目录。只通过脚本访问，不要整文件读入上下文。
- `references/authentication.md`：校验串算法、环境变量和常见鉴权错误。
- `references/operations.md`：风险分级、变更确认和典型操作流程。
- `LICENSE`、`NOTICE`：Apache License 2.0 许可证与归属声明。

运行环境只需 Node.js 18 或更高版本，无第三方依赖。以下命令均以本 `SKILL.md` 所在目录为当前目录，使用相对路径。

## 必须遵守

1. **先查目录，不猜接口。** 先用 `search` 找到接口 ID，再用 `show` 核对 endpoint、业务参数、条件必填项、返回码和备注；不要把目录中的“必填提示”当成完整业务校验。
2. **凭据按需询问。** 只有调用鉴权接口且 `auth-status` 显示缺少凭据时才询问使用者。只索取：
   - API 用户名（`CNDNS_RESOURCE_USERNAME`）
   - API 密码（`CNDNS_RESOURCE_API_PASSWORD`）
   - 账号邮箱（`CNDNS_RESOURCE_EMAIL`）

   明确说明“API 密码是美橙 API 管理处设置的接口密码，不是网站登录密码”，并提醒调用方 IP 需在 API 管理处加入白名单。
3. **保护秘密。** 不把密码、邮箱、校验串写进 Skill、目录、命令参数、示例、日志或最终回复。凭据只通过当前命令进程的环境变量或宿主提供的临时秘密机制传递；不要将凭据持久化到文件，除非使用者另行明确要求。
4. **变更必须先确认。** `risk: "write"` 包含新增、修改、删除、购买、续费、升级、开通、提交、重装、重启、开关机、改密等操作。调用前向使用者列出接口名称、目标产品/域名、关键参数、可能费用和不可逆影响，获得明确的“确认/执行”后再加 `--confirmed`。只读接口无需此确认。
5. **以真实返回为准。** 不编造成功结果。检查 `ok`、`status`、`response` 和 `matchedResultCodes`；美橙可能以 HTTP 200 返回 `"status":"failed"`。

## 工作流

### 1. 查找与查看接口

```powershell
node ".\scripts\cndns_resource_skill.mjs" search "解析列表" --category "域名"
node ".\scripts\cndns_resource_skill.mjs" show 55
```

可用 `categories` 查看全部 26 个分类。命令均输出 JSON。`show` 的 `parameters` 提供正文字段，`parameterTables` 保留额外枚举/明细表，`notes` 常含响应字段说明。

### 2. 检查凭据

```powershell
node ".\scripts\cndns_resource_skill.mjs" auth-status
```

若缺少凭据，先向使用者询问上述三项。随后仅在执行调用的工具进程中设置 `CNDNS_RESOURCE_USERNAME`、`CNDNS_RESOURCE_API_PASSWORD`、`CNDNS_RESOURCE_EMAIL`；不要用 `--username` 等命令行参数传递秘密。调用完成后，如环境允许，清理临时变量。

鉴权算法、时间格式和错误码见 [references/authentication.md](references/authentication.md)。

### 3. 调用接口

只读接口示例：

```powershell
node ".\scripts\cndns_resource_skill.mjs" call 55 --params '{"domainname":"example.com"}'
```

也可重复传 `--param key=value`：

```powershell
node ".\scripts\cndns_resource_skill.mjs" call 38 --param domain-name=cndns --param tld=.com
```

写入接口先完成使用者确认，再执行：

```powershell
node ".\scripts\cndns_resource_skill.mjs" call 56 --params '{"domainname":"example.com","rec_item":"www","rec_type":"A","rec_level":"10","rec_value":"127.0.0.1","rec_ttl":"28800"}' --confirmed
```

鉴权接口默认使用 `POST application/x-www-form-urlencoded`，避免校验串进入 URL；公开域名查询默认用 `GET`。如果文档明确要求 POST（例如 Base64 图片参数），保持默认 POST 即可。

### 4. 解释结果

- 退出码 `0`：命令完成且 API 未返回逻辑失败。
- 退出码 `1`：工具错误、HTTP 错误或 API 返回 `"status":"failed"`。
- 退出码 `2`：`AUTH_REQUIRED`，停止重试并向使用者询问凭据。
- 退出码 `3`：`CONFIRMATION_REQUIRED`，说明影响并等待明确确认。
- `matchedResultCodes`：从接口文档匹配到的返回码及说明。
- `warnings`：缺少被文档标为必填的字段，或使用了文档未列出的字段；应核对后再决定是否重试。

## 注意事项

- URL 中写 `/product/checkproname.aspx` 这类带空格、中文占位域名的文档地址已规范化为纯 endpoint。
- `/hosting/PackFile.aspx` 同时对应“文件夹压缩”(112) 与“文件解压”(113)，必须用数字 ID 调用。
- `public: true` 的接口不需要凭据；当前目录中域名查询使用文档指定的 `http://dmcheck.cndns.com/check.aspx`。
- 对多条件必填、二选一或动态必填参数，结合 `parameterTables` 与 `notes` 判断；不要机械地只补 `required: true` 的字段。
- 发生 `10001` 时提示检查 API 管理处 IP 白名单；`10002`/`10003`/`10004` 指向 API 有效期、待审或禁用的状态；`10008` 指向校验串/三项凭据不一致。详见鉴权参考。

## 许可证

本项目采用 Apache License 2.0。许可证不授予美橙互联、CNDNS 名称或商标的使用权，也不改变开放平台服务规则。

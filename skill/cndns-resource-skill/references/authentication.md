# 美橙 API 身份验证

来源：`https://open.cndns.com/` → “权限验证”，文档 ID 37。

## 请求参数

除目录中标记为 `public: true` 的接口外，每个接口都需要在 GET 查询串或 POST 表单中附加：

| 参数 | 说明 |
| --- | --- |
| `username` | 美橙站点注册用户名 / API 管理处显示的账号 |
| `otime` | 17 位北京时间：`yyyyMMddHHmmssSSS` |
| `checksum` | `md5(username + md5(apiPassword) + otime + email)`，小写十六进制 |

`apiPassword` 是 API 管理处的接口密码，不是网站登录密码。`email` 是账号中填写并用于 API 校验的邮箱，必须与美橙侧完全一致。

脚本会在每次请求前用当前北京时间重新生成 `otime` 和 `checksum`。不要把 `username`、`otime`、`checksum` 放进 `--params`；脚本会拒绝手工覆盖，以防止校验串过期或泄露。

## 环境变量

```text
CNDNS_RESOURCE_USERNAME
CNDNS_RESOURCE_API_PASSWORD
CNDNS_RESOURCE_EMAIL
```

Skill 脚本不保存这些值。由调用者把它们注入单个 CLI 进程环境；MCP 服务可在自身进程内存保存，或从同名的 MCP 客户端 `env` 配置读取。

## 常见返回码

| 代码 | 含义 | 建议动作 |
| --- | --- | --- |
| `10000` | 验证通过 | 继续业务处理 |
| `10001` | IP 被禁止 | 到美橙 API 管理处加入当前出口 IP |
| `10002` | API 已过有效期 | 检查或续期 API 权限 |
| `10003` | API 申请待审 | 等待审核完成 |
| `10004` | API 被禁止 | 检查账号/API 管理状态 |
| `10005` | 无可使用 API 的权限 | 检查账号的 API 权限 |
| `10006` / `10007` | API 密码或用户信息读取失败 | 核对账号与 API 设置 |
| `10008` | 校验串错误 | 核对三项凭据、邮箱、时钟与算法 |
| `10022` | 非法访问 | 核对 endpoint 与参数 |
| `10023` | IP 在黑名单 | 联系服务商处理 |
| `10035` | 提交时间非法 | 校准系统时间并使用 17 位北京时间 |
| `10036` | 重复提交 | 不要原样重复提交，先核对前一次结果 |
| `10041` | 只能是当天操作时间 | 检查客户端时钟日期 |

在本 Skill 根目录运行：

```powershell
node ".\scripts\cndns_resource_skill.mjs" verify
```

该命令调用 `/checkapi.aspx` 并报告 `authValid` 与匹配到的返回码。

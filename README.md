# hylqs-ielts · 雅思个人笔记本

面向单人使用的雅思练习记录网站，配套 [IELTS Coach](https://github.com/hylqs97/ielts-coach)。支持听说读写四科的笔记、练习、错题、计划、分数来源、搜索和 JSON 导出。网页与 MCP 共享同一份私有数据。

## 部署自己的实例

1. 将仓库导入 Vercel，使用根目录、Node.js 22 和仓库中的 vercel.json。静态文件在 public，服务端入口在 api/notebook.js。
2. 为这个项目单独创建 **Private** Vercel Blob 存储，连接 Production 环境，确认已提供 BLOB_READ_WRITE_TOKEN。
3. 分别运行两次下方命令生成独立密钥，将结果保存在密码管理器中。将两条值分别配置为 Production 的 NOTEBOOK_KEY 和 COACH_KEY，作为敏感环境变量。不要把值写进仓库或前端。
4. 部署后访问自己的域名，使用 NOTEBOOK_KEY 登录。确认新增记录后刷新能看到该记录。请勿给不可信的预览部署配置生产密钥。

~~~sh
node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"
~~~

## 接入 Codex

将 COACH_KEY 对应的值设置为本机用户环境变量 IELTS_COACH_TOKEN。换成自己的域名，在读到该变量的新终端中运行：

~~~sh
codex mcp add ielts-notebook --url https://example.com/mcp --bearer-token-env-var IELTS_COACH_TOKEN
codex mcp get ielts-notebook
~~~

新建对话，要求教练查询最近 14 天的练习。MCP 提供 list_entries、add_entry、finish_plan，分别用于查询、追加、完成计划。修改正文及删除记录需要网页登录密钥。详细字段见 [客户端说明](https://github.com/hylqs97/ielts-coach/blob/main/docs/notebook.md)。

## 运维说明

- 登录页对外开放，读取和写入记录都需要密钥。仅限单人使用，持有 Agent 密钥者可以读取所有记录，请勿共享。网页密钥保存在当前标签页的 sessionStorage，使用共享设备时请退出。
- 每次写入更新一个私有 JSON 对象，使用版本校验防止覆盖并发修改。记录总量上限为 3,500,000 字节，请定期导出。计划本身不会触发定时提醒。
- 本地运行 npm ci 和 npm test 做离线检查，不访问生产数据。需要联调时用独立测试存储和测试密钥运行 vercel dev。

## 自动部署与许可

在 Vercel 项目的 Settings → Git 中连接你自己的仓库，将生产分支设为 main。推送后，在 Deployments 中核对提交号和构建状态。使用独立的预览存储做测试，避免让预览版本读写生产笔记。

本项目使用 [MIT 许可证](LICENSE)。仓库只提供代码，部署者需自行配置存储和密钥。

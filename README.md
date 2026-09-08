# Photo Price

面向门店员工的微信小程序：拍照录入商品价格，再通过商品照片查询本店历史定价。

## 当前闭环

1. 员工首次进入小程序并设置店铺码；同店员工使用相同店铺码。
2. “扫码录入”：扫商品条码（图片可选）并填写价格；同一条码再次录入自动合并并追加价格历史。
3. “扫码查价”：扫条码直接返回该商品最新价与历史价；未录入则转入录入并预填条码。
4. “名称查价”：无条码商品按名称查询；输入名称或条码在当前店铺内模糊搜索。
5. 无条码商品录入时名称必填，照片可选。
6. 拍照查价保留为备用：先尝试从照片解码条码，再按主体特征在当前店铺匹配候选。

## 技术栈

- 小程序端：微信小程序原生框架
- 后端：Node.js + TypeScript + Express
- 开发存储：本地图片目录 + `server/data/catalog.json`
- 生产数据模型：MySQL + Prisma，独立于商城主数据表
- 生产图片：腾讯云 COS + HTTPS CDN
- 查询主链路：扫码条码精确匹配 + 名称模糊搜索；拍照识别（服务端照片条码解码 + Sharp 主体感知哈希 + 候选确认）保留为备用链路

## 快速开始

```powershell
cd server
npm.cmd install
Copy-Item .env.example .env
npm.cmd run dev
```

API 默认运行在 `http://localhost:3000`。使用微信开发者工具打开 `miniapp` 目录，并按真机联调环境修改 `miniapp/utils/config.js` 中的 `API_BASE_URL`。

## 文档

- [产品需求](docs/product-requirements.md)
- [系统架构](docs/architecture.md)
- [接口契约](docs/api-contract.md)
- [数据库模型](docs/database-schema.md)
- [开发路线图](docs/roadmap.md)
- [生产部署](server/DEPLOYMENT.md)

# API 契约

基础路径：`/v1`

## 录入或更新商品价格

`POST /products`。优先使用扫条码录入：传 JSON body 即可，无需图片；需要附带照片时改用 `multipart/form-data` 并同时传 `image`。

字段：

- `barcode`：商品条码，选填。来自小程序 `wx.scanCode` 的扫码结果；服务端会做归一化（12 位 UPC-A 自动转为 13 位 EAN-13 后落库）。
- `image`：商品图片，选填。支持 JPG、PNG、WebP，最大 8MB。
- `name`：商品名称。无条码时必填（用于后续名称查询），有条码时选填。
- `price`：商品价格，必填，必须大于 0。
- `source`：`camera` 或 `album`，仅在携带图片时有意义。

行为：

- 店铺内条码已存在：合并到该商品并追加价格记录，响应 `matchedExisting: true`。
- 条码不存在：创建带条码的新商品。
- 无条码且带图片：服务端先尝试从图片解码条码；仍无条码且未提供名称时返回 `PRODUCT_NAME_REQUIRED`。

响应示例（无图录入时 `imageUrl` 为空）：

```json
{
  "productId": "prod_123",
  "productName": "矿泉水 550ml",
  "barcode": "6901234567892",
  "imageUrl": "",
  "price": 2.5,
  "currency": "CNY",
  "matchedExisting": false,
  "priceCount": 1,
  "sampleCount": 0,
  "createdAt": "2026-07-26T00:00:00.000Z",
  "updatedAt": "2026-07-26T00:00:00.000Z"
}
```

## 扫码查价

`GET /products/by-barcode?code=6901234567892`

按当前店铺精确返回该条码商品，包含最新价格、`priceHistory` 等详情。未录入时返回 404 `PRODUCT_NOT_FOUND`，小程序据此直接转入录入流程并预填条码。

## 名称模糊查询

`GET /products/search?q=可乐&page=1&pageSize=20`

在当前店铺内按商品名称或条码做包含匹配（大小写不敏感），按最近更新排序，返回商品摘要列表。用于无条码商品查询和扫码失败时的兜底。

## 商品详情

`GET /products/:id`

按当前店铺返回商品摘要、最新价格与最近 10 条价格历史，扫码查价与名称搜索结果统一跳转到该接口渲染价格页。

## 店铺商品列表

`GET /products?page=1&pageSize=20`

返回当前店铺最近更新的商品（用于“最近定价”列表），绝不跨店查询。

## 追加商品图片样本

`POST /products/:id/images`，请求类型为 `multipart/form-data`。

字段：

- `image`：同一商品的另一角度或场景图片，必填。
- `storeId`：当前店铺标识，必填，商品必须属于该店铺。
- `userId`：操作员工标识，必填。
- `source`：`camera` 或 `album`。

小程序先通过 `POST /products` 保存主图、商品和价格，再逐张调用此接口追加其余样本。每个商品最多保留 12 张样本；相似度达到 `0.98` 的重复图片不会重复保存，检测到与商品不一致的条码时返回 `BARCODE_CONFLICT`。

响应示例：

```json
{
  "productId": "prod_123",
  "imageAdded": true,
  "imageUrl": "https://img.example.com/product_456.jpg",
  "sampleCount": 3
}
```

## 拍照查价

`POST /recognitions`，请求类型为 `multipart/form-data`。

字段：`image`、`storeId`、`userId`、`source`。命中后返回商品、最新价格、`priceHistory`、查询图片和历史样本图片。

评测模式额外传入 `evaluationMode=true`，可选传入 `cropApplied=true`。评测模式始终保存 Top 5 原始候选和分数，不会返回 `PRODUCT_NOT_FOUND`，也不会把评测照片加入商品样本。

匹配顺序：

1. 图片内识别到条码时，按当前店铺的条码精确匹配。
2. 没有条码时，按商品主体图片特征匹配当前店铺的 Top 5 商品。
3. 多样本商品按最佳样本 85% 和次佳样本 15% 聚合得分，并返回实际命中的历史样本图片。
4. 置信度达到自动阈值且与第二名保持最小分差时返回 `completed`。
5. 置信度处于候选区间时返回 `needs_confirmation`，前端展示候选商品。

候选确认：`POST /recognitions/:id/confirm`

```json
{
  "storeId": "STORE001",
  "userId": "clerk_123",
  "productId": "prod_123"
}
```

确认成功后，本次查询图片会加入该商品的图片样本。

未命中响应：

```json
{
  "error": {
    "code": "PRODUCT_NOT_FOUND",
    "message": "没有找到历史定价，请先录入商品价格"
  }
}
```

低于候选复核阈值才会返回 `PRODUCT_NOT_FOUND`。达到候选复核阈值只会进入人工确认；只有同时达到自动命中阈值和最小分差时才会直接返回价格。

## 识别评测

评测照片仍通过 `POST /recognitions` 上传，但需要设置 `evaluationMode=true`。响应新增：

- `evaluationMode`：固定为 `true`。
- `evaluationOutcome`：正式查询逻辑对应的 `auto_match`、`needs_confirmation` 或 `not_found`。
- `cropApplied`：上传前是否裁剪了目标商品。
- `candidates`：不经过候选阈值过滤的原始 Top 5 商品及分数。

通过 `POST /recognitions/:id/feedback` 标注正确答案：

- `evaluation_correct`：原始首选商品正确，`selectedProductId` 应为首选商品。
- `evaluation_wrong`：原始首选错误，`selectedProductId` 必须是照片中的正确商品。
- `evaluation_unknown`：照片中的商品尚未录入。
- `unclear_image`：照片不可用于评测。

`GET /recognitions/evaluations?storeId=STORE001&page=1&pageSize=20` 返回评测记录、标签和汇总指标，包括首选准确率、候选覆盖率、陌生商品拒识率与最终决策准确率。评测记录不能调用候选确认接口。

## 查询详情与历史

- `GET /recognitions/:id`：查询单次识别详情。
- `GET /recognitions/history?storeId=STORE001&page=1&pageSize=20`：查询当前店铺识别历史。
- `POST /recognitions/:id/feedback`：提交错误商品、错误价格或图片不清晰反馈。

## 生产鉴权要求

MVP 为方便联调直接接收 `storeId`。生产服务必须从已验证会话中取得 `userId`，再检查 `StoreMember`，不能依靠客户端自行声明店铺身份。

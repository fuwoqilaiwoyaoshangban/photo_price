# API 契约

基础路径：`/v1`

## 录入或更新商品价格

`POST /products`，请求类型为 `multipart/form-data`。

字段：

- `image`：商品图片，必填，支持 JPG、PNG、WebP，最大 8MB。
- `storeId`：当前店铺标识，必填。
- `userId`：操作员工标识，必填。
- `name`：商品名称，选填。
- `price`：商品价格，必填，必须大于 0。
- `source`：`camera` 或 `album`。

响应示例：

```json
{
  "productId": "prod_123",
  "productName": "矿泉水 550ml",
  "imageUrl": "http://localhost:3000/uploads/product_123.jpg",
  "price": 2.5,
  "currency": "CNY",
  "matchedExisting": false,
  "priceCount": 1,
  "createdAt": "2026-07-26T00:00:00.000Z",
  "updatedAt": "2026-07-26T00:00:00.000Z"
}
```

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

## 查询店铺商品

`GET /products?storeId=STORE001&page=1&pageSize=20`

返回当前店铺最近更新的商品，绝不跨店查询。

## 拍照查价

`POST /recognitions`，请求类型为 `multipart/form-data`。

字段：`image`、`storeId`、`userId`、`source`。命中后返回商品、最新价格、`priceHistory`、查询图片和历史样本图片。

匹配顺序：

1. 图片内识别到条码时，按当前店铺的条码精确匹配。
2. 没有条码时，按商品主体图片特征匹配当前店铺的 Top 3 商品。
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

低于候选阈值才会返回 `PRODUCT_NOT_FOUND`。

## 查询详情与历史

- `GET /recognitions/:id`：查询单次识别详情。
- `GET /recognitions/history?storeId=STORE001&page=1&pageSize=20`：查询当前店铺识别历史。
- `POST /recognitions/:id/feedback`：提交错误商品、错误价格或图片不清晰反馈。

## 生产鉴权要求

MVP 为方便联调直接接收 `storeId`。生产服务必须从已验证会话中取得 `userId`，再检查 `StoreMember`，不能依靠客户端自行声明店铺身份。

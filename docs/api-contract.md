# API 契约

基础路径：`/v1`

## 创建识别任务

`POST /recognitions`

请求类型：`multipart/form-data`

字段：

- `image`: 商品图片文件，必填。
- `userId`: 用户 ID，可选，MVP 可用匿名 ID。
- `source`: `camera` 或 `album`。

响应：

```json
{
  "recognitionId": "rec_123",
  "status": "completed",
  "imageUrl": "https://cdn.example.com/images/rec_123.jpg",
  "topCandidate": {
    "productId": "prod_123",
    "name": "示例商品",
    "brand": "示例品牌",
    "category": "食品饮料",
    "spec": "500ml",
    "confidence": 0.86
  },
  "price": {
    "min": 3.9,
    "max": 5.9,
    "median": 4.9,
    "currency": "CNY",
    "confidence": 0.78,
    "updatedAt": "2026-07-26T00:00:00.000Z"
  },
  "sources": [
    {
      "name": "内部价格库",
      "price": 4.9,
      "url": null,
      "updatedAt": "2026-07-26T00:00:00.000Z"
    }
  ],
  "candidates": []
}
```

## 查询识别详情

`GET /recognitions/:id`

响应同创建识别任务。

## 查询历史

`GET /recognitions/history?userId=xxx&page=1&pageSize=20`

响应：

```json
{
  "items": [
    {
      "recognitionId": "rec_123",
      "thumbnailUrl": "https://cdn.example.com/thumb.jpg",
      "productName": "示例商品",
      "priceRange": "3.90-5.90",
      "createdAt": "2026-07-26T00:00:00.000Z"
    }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 1
}
```

## 提交纠错反馈

`POST /recognitions/:id/feedback`

请求：

```json
{
  "userId": "user_123",
  "type": "wrong_product",
  "selectedProductId": "prod_456",
  "comment": "包装相似，但规格不对"
}
```

响应：

```json
{
  "ok": true
}
```

## 错误格式

```json
{
  "error": {
    "code": "IMAGE_TOO_LARGE",
    "message": "图片大小不能超过 8MB"
  }
}
```

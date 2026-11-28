# TMAPI 1688 Server

Node.js + Express + PostgreSQL server, jeta **TMAPI (1688)** er upor ekta cache/proxy layer hishebe kaj kore.
Frontend shudhu ei server er `/api/...` call korbe, **TMAPI apikey kokhono frontend a dibe na**.

- Hosting: **Render** (Web Service + PostgreSQL)
- Prottiti TMAPI response DB te cache hoy, tai ekoi data bar bar call korle credit khorco hoy na
- `super`, `best-sellers`, `today`, `top` list gulo **prottidin 1 bar** auto build hoy, request e shudhu DB theke pore

---

## 1. Project structure

```
tmapi-server/
├─ package.json
├─ render.yaml            # Render blueprint (web + db)
├─ .env.example
└─ src/
   ├─ server.js           # boot, migrate, cron
   ├─ app.js              # middleware + routes + error handler
   ├─ config.js           # env config
   ├─ db.js               # pg pool + auto table create
   ├─ cache.js            # DB cache (TTL + duplicate request merge)
   ├─ tmapi.js            # TMAPI client (apikey header, retry)
   ├─ curated.js          # daily super/best-sellers/today/top builder
   ├─ utils.js            # normalize item, scoring, helpers
   └─ routes/
      ├─ categories.js  products.js  deals.js  admin.js  helpers.js
```

---

## 2. Local setup

**Lagbe:** Node.js 18+, PostgreSQL, TMAPI apikey ([Console → API Keys](https://tmapi.top)).

```bash
npm install
cp .env.example .env     # .env khule TMAPI_API_KEY, DATABASE_URL, ADMIN_KEY dao
npm run dev              # ba: npm start
```

Local Postgres database banate:

```bash
createdb tmapi
# DATABASE_URL=postgresql://postgres:password@localhost:5432/tmapi
```

Table gulo **auto create** hoy (kono migration command lagbe na).

Test:

```bash
curl http://localhost:3000/health
curl "http://localhost:3000/api/products/search?q=bag"
```

Server prothombar start hole background e aj er curated list build korte thake (kichu seconds lage).
Seta ready hoyni emon somoy `/api/products/super` call korle build shesh howa porjonto wait kore.

---

## 3. Environment variables

| Variable | Required | Default | Kaj |
|---|---|---|---|
| `TMAPI_API_KEY` | ✅ | – | TMAPI apikey |
| `DATABASE_URL` | ✅ | – | Postgres connection string |
| `ADMIN_KEY` | ✅ | – | `/api/admin/*` er password (`x-admin-key` header) |
| `PORT` | | `3000` | Render nijei set kore |
| `TMAPI_BASE_URL` | | `http://api.tmapi.top` | Docs e `http` dewa ache. `https` support korle change korte paro |
| `CORS_ORIGINS` | | (sob allow) | Frontend URL, comma diye. Production e **obossoi** set koro |
| `DEFAULT_LANGUAGE` | | `en` | `en zh ru vi ja ko` (TMAPI te Bengali nai) |
| `APP_TIMEZONE` | | `Asia/Dhaka` | "Aj" ar daily cron er timezone |
| `DATABASE_SSL` | | auto | `true/false`. Khali rakhle: localhost/internal URL = SSL off, external URL = SSL on |
| `RATE_LIMIT_PER_MIN` | | `120` | Per IP, per minute |
| `TTL_CATEGORIES` | | `86400` | Category cache (sec) = 1 din |
| `TTL_SEARCH` | | `600` | Search cache = 10 min |
| `TTL_CATEGORY_PRODUCTS` | | `900` | Category product cache = 15 min |
| `TTL_DETAIL` | | `21600` | Product detail cache = 6 ghonta |
| `TTL_SHIPPING` | | `21600` | Shipping fee cache = 6 ghonta |
| `TTL_IMAGE_SEARCH` | | `1800` | Image search cache = 30 min |
| `CURATED_SEEDS` | | 12 ta default | Daily list er keyword (Chinese), comma diye |
| `CURATED_PAGES_PER_SEED` | | `2` | Seed prothi koyta page (1 page = 20 product) |
| `CURATED_MIN_RATING` | | `4` | Super list er minimum rating |
| `CURATED_LANGUAGE` | | `en` | Curated list er title language |
| `ENABLE_CRON` | | `true` | Daily cron on/off |

> **API credit hishab:** Daily refresh e `seeds × pages` ta TMAPI call hoy. Default `12 × 2 = 24 call/din`.
> Kom korte chaile `CURATED_PAGES_PER_SEED=1` ba `CURATED_SEEDS` e kom keyword dao.

---

## 4. Render a deploy

### Option A: Blueprint (shobcheye sohoj)

1. Code **GitHub** e push koro.
2. Render Dashboard → **New → Blueprint** → repo select koro. `render.yaml` theke Web Service + PostgreSQL duitai ekshathe toiri hobe.
3. Prompt aslei `TMAPI_API_KEY` ar `CORS_ORIGINS` (frontend URL) dao. `ADMIN_KEY` auto generate hoy.
4. Deploy shesh hole `https://<your-service>.onrender.com/health` open koro → `{"ok":true,"db":true}` dekhle thik ache.

### Option B: Manual

1. **New → PostgreSQL** → create. Tarpor **Internal Database URL** copy koro.
2. **New → Web Service** → repo select:
   - Runtime: `Node`
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Health Check Path: `/health`
3. **Environment** e dao: `DATABASE_URL` (Internal URL), `TMAPI_API_KEY`, `ADMIN_KEY`, `CORS_ORIGINS`, `NODE_VERSION=20`.
4. Deploy.

### Deploy er por

```bash
# Curated list (super/best-sellers/today/top) ekhoni build korte chaile:
curl -X POST https://<your-service>.onrender.com/api/admin/refresh -H "x-admin-key: YOUR_ADMIN_KEY"

# Status dekhte:
curl https://<your-service>.onrender.com/api/admin/status -H "x-admin-key: YOUR_ADMIN_KEY"
```

### Render er kichu jinis (jene rakho)

- **Free web service inactive thakle sleep kore.** Sleep e thakle midnight cron cholbe na. Tai server bhalo kore: request ashar somoy jodi aj er list na thake, **purono list dekhiye background e notun list build kore** (lazy refresh). Mane cron miss holeo list update hobe.
- Always-on dorkar hole paid plan nao, ba ekta uptime pinger e `/health` ping koro.
- Free PostgreSQL e limit/expiry thakte pare. Render er current plan details check koro, production e paid DB use kora bhalo.
- `Internal Database URL` use korle SSL lage na. External URL use korle (`...render.com`) SSL auto on hoy.

---

## 5. API Response format

Shob success response:

```json
{ "success": true, "data": <...>, "meta": { ... } }
```

Error response:

```json
{ "success": false, "error": { "code": "HTTP_400", "message": "q (search keyword) is required" } }
```

| Status | Mane |
|---|---|
| `400` | Parameter bhul / missing |
| `401` | Admin key bhul |
| `413` | Image boro |
| `429` | Rate limit |
| `502` | TMAPI error (`error.details` e upstream `status/code/msg` thake) |
| `503/500` | Server / DB problem |

### Product item shape (list er shob endpoint e same)

```json
{
  "id": "915310259717",
  "url": "https://detail.1688.com/offer/915310259717.html",
  "title": "Men's short sleeve T-shirt ...",
  "titleOriginal": "夏季短袖T恤男士...",
  "image": "https://cbu01.alicdn.com/img/ibank/....jpg",
  "price": 8.9,
  "priceMin": 8.9,
  "priceMax": 8.9,
  "originPrice": null,
  "currency": "CNY",
  "moq": 1,
  "quantityPrices": [{ "begin_num": 1, "end_num": 999, "price": "8.90" }],
  "salesCount": 300,
  "salesText": "已售300+件",
  "rating": 4.0,
  "repurchaseRate": 12,
  "shop": {
    "name": "广州淘圣制衣有限公司", "url": "http://shop...1688.com",
    "isFactory": true, "isSuperFactory": false, "isPowerfulSeller": false,
    "years": 6, "score": 4.0
  },
  "areaFrom": ["广东", "广州市"],
  "freeShipping": false,
  "shipIn48h": false,
  "categoryPath": ["315", "10165"],
  "tag": null
}
```

- **`price` CNY (Chinese Yuan) te.** BDT te dekhate frontend (ba nijer config) e exchange rate diye convert korte hobe.
- Kono field TMAPI na dile `null` ba khali array thake. Frontend e null-safe render koro.
- `titleOriginal` = Chinese title, `title` = selected language er title (language `zh` hole duita same).
- Curated list gulor item e extra `rank` ar `score` field thake.
- List endpoint e `meta`: `{ page, pageSize, total, hasNext, cached }`. (`total` kokhono `null` hote pare, tai `hasNext` use koro)

---

## 6. API Reference

Base URL: `http://localhost:3000` (local) / `https://<your-service>.onrender.com` (production)

### 6.1 `GET /api/categories`

Category list. `cat_id` na dile shob **first-level** category, dile oi category er info + children + path.

| Param | Required | Note |
|---|---|---|
| `cat_id` | ❌ | Category ID |

```bash
curl "http://localhost:3000/api/categories"
curl "http://localhost:3000/api/categories?cat_id=201149004"
```

`cat_id` dile `data` (TMAPI er original shape):

```json
{
  "id": "201149004", "name": "儿童饰品", "name_en": "Children's Jewelry", "level": 1,
  "parent_id": "54", "has_children": true,
  "children": [
    { "id": "201545016", "name": "儿童脚饰", "name_en": "Children's Anklets / Foot Jewelry", "level": 2, "has_children": false }
  ],
  "path": [
    { "id": "54", "name": "服饰配件、饰品", "name_en": "Apparel Accessories & Jewelry" },
    { "id": "201149004", "name": "儿童饰品", "name_en": "Children's Jewelry" }
  ]
}
```

Category menu: age `/api/categories` diye main category dekhao → click korle `?cat_id=` diye children → `has_children: false` hole `/api/products/category?cat_id=...` diye product dekhao.

---

### 6.2 `GET /api/products/search`

Keyword diye search.

| Param | Required | Default | Note |
|---|---|---|---|
| `q` | ✅ | – | Search keyword (max 100) |
| `page` | | `1` | |
| `limit` | | `20` | Max 20 |
| `sort` | | `default` | `default` `sales` `price_up` `price_down` |
| `language` | | `en` | `en zh ru vi ja ko` |
| `cat_id` | | – | Category filter (`language=zh` hole kaj kore na) |
| `price_start` `price_end` | | – | Price range (CNY) |
| `new_arrival` `support_dropshipping` `free_shipping` `is_super_factory` | | – | `true/false` |

```bash
curl "http://localhost:3000/api/products/search?q=phone%20case&sort=sales&page=1&limit=20&free_shipping=true"
```

Response: `data` = product item array, `meta` = `{ page, pageSize, total, hasNext, query, cached }`.

---

### 6.3 `GET /api/products/category`

Category wise product.

| Param | Required | Default | Note |
|---|---|---|---|
| `cat_id` | ✅ | – | |
| `page` `limit` `sort` `language` | | | Search er motoi |
| `price_start` `price_end` `new_arrival` `support_dropshipping` `free_shipping` `is_super_factory` | | | Filter |

```bash
curl "http://localhost:3000/api/products/category?cat_id=1031922&page=1&sort=sales"
```

---

### 6.4 `GET /api/products/super`

Daily curated **top 100**: bhalo rating + sales + repurchase rate + shop quality er score onujayi. DB te save thake, aj er data na thakle purono dekhiye background e update hoy.

| Param | Default | Note |
|---|---|---|
| `page` | `1` | |
| `limit` | `100` | Max 200 |

`meta`: `{ page, limit, total, hasNext, date: "2026-11-26", updatedAt }`

---

### 6.5 `GET /api/deals/best-sellers`

Daily curated **top 100 best seller** (sales count onujayi). Params ar response `super` er motoi.

### 6.6 `GET /api/deals/today`

**Ajker best 20** (super list er top 40 theke date-seed diye pick kora, tai prottidin alada hoy, kintu ekdin er moddhe same thake). Params: `page`, `limit` (default `20`).

### 6.7 `GET /api/products/top`

**Home page feed.** Shob category theke mix kora (round-robin) product, max 200 ta. Infinite scroll er jonno `page` use koro.

| Param | Default |
|---|---|
| `page` | `1` |
| `limit` | `20` (max 200) |

```bash
curl "http://localhost:3000/api/products/top?page=1&limit=20"
```

---

### 6.8 `GET|POST /api/products/img-search`

Image diye similar product khuja.

**Input (ekta dite hobe):**

| Field | Note |
|---|---|
| `img_url` | Image er URL. Alibaba er image hole direct, onno site er hole server auto convert kore |
| `img_base64` | User upload korle. **JPEG only, max ~100KB** (frontend e compress koro). `data:image/jpeg;base64,` prefix thakle cholbe |

Baki param: `page`, `limit`, `sort`, `language`, `price_start`, `price_end`, `support_dropshipping`, `is_factory`, `verified_supplier`, `free_shipping`, `new_arrival`.

```bash
# URL diye
curl "http://localhost:3000/api/products/img-search?img_url=https://example.com/shoe.jpg"

# Upload (base64) diye
curl -X POST http://localhost:3000/api/products/img-search \
  -H "Content-Type: application/json" \
  -d '{"img_base64":"/9j/4AAQSkZJRg...","page":1}'
```

Response: product item array (search er motoi).

---

### 6.9 `GET /api/products/:productId`

Product details (title, images, SKU, price, stock, shop, etc.). `data` = **TMAPI er original response** (normalize kora na, karon details e onek field ache).

| Param | Default | Note |
|---|---|---|
| `language` | `en` | `en zh ru th pt es tr vi ja ko` |

```bash
curl "http://localhost:3000/api/products/859086919394?language=en"
```

`data` er main field gulo:

```json
{
  "item_id": 859086919394,
  "title": "...",
  "product_url": "https://detail.1688.com/offer/859086919394.html",
  "category_id": 1037924,
  "root_category_id": 312,
  "currency": "CNY",
  "offer_unit": "件",
  "main_imgs": ["https://cbu01.alicdn.com/img/ibank/....jpg"],
  "video_url": "https://cloud.video.taobao.com/play/....mp4",
  "detail_url": "https://itemcdn.tmall.com/1688offer/...",
  "sale_count": "175",
  "product_props": [{ "产品类别": "睡衣" }],
  "price_info": { "price": "25.90", "price_min": "25.90", "price_max": "29.89" },
  "tiered_price_info": { "begin_num": 1, "prices": [{ "beginAmount": "1", "price": "29.89" }] },
  "mixed_batch": { "mix_amount": 10000, "mix_begin": 0, "mix_num": 1000 },
  "shop_info": { "shop_name": "...", "shop_url": "...", "seller_member_id": "..." },
  "delivery_info": { "location": "江苏省连云港市", "delivery_fee": 4, "unit_weight": 0, "template_id": "16519567" },
  "service_tags": ["7天无理由退货"],
  "sku_props": [
    { "pid": "0", "prop_name": "颜色", "values": [{ "vid": "0", "name": "黄色豹纹", "imageUrl": "https://..." }] }
  ],
  "skus": [
    {
      "skuid": "5674557541674", "sale_price": "29.89", "stock": 4975,
      "props_ids": "0:1;1:2", "props_names": "颜色:白色豹纹;尺码:L",
      "package_info": { "weight": 0.12, "length": 0, "width": 0, "height": 0 }
    }
  ]
}
```

- Variant select: `sku_props` diye color/size option dekhao, user select korle `props_ids` (`"0:1;1:2"` format) match kore `skus` theke price/stock nao.
- Quantity onujayi price: `tiered_price_info.prices`.

> `/api/products/search`, `/category`, `/super`, `/top`, `/img-search` — ei fixed path gulo `:productId` er age define kora, tai conflict hoy na.

### 6.10 `GET /api/products/:productId/shipping` (extra)

China er bhitore shipping fee (province wise). Bangladesh porjonto shipping er jonno na, shudhu 1688 er domestic shipping.

| Param | Required | Note |
|---|---|---|
| `province` | ✅ | Chinese province name, e.g. `广东` / `Guangdong` |
| `quantity` | | Default 1 |
| `weight` | | Total weight (kg) |

```json
{ "shipping_to": "内蒙古", "unit": "kg", "first_unit": 1, "first_unit_fee": 9, "next_unit": 1, "next_unit_fee": 7, "total_quantity": 1, "total_weight": 2, "total_fee": 16 }
```

---

### 6.11 Admin (`x-admin-key` header lagbe)

| Endpoint | Kaj |
|---|---|
| `POST /api/admin/refresh` | Curated list gulo ekhoni abar build (`202`, background e) |
| `GET /api/admin/status` | Prottiti list er date, count, updatedAt |
| `POST /api/admin/purge-cache` | Expired cache delete |

### 6.12 `GET /health`

`{"ok":true,"db":true,"time":"..."}` — Render health check.

---

## 7. Frontend setup

### 7.1 Env

```bash
# Vite
VITE_API_URL=https://<your-service>.onrender.com/api
# Next.js
NEXT_PUBLIC_API_URL=https://<your-service>.onrender.com/api
```

Server er `CORS_ORIGINS` e frontend er domain add korte bhulo na.

### 7.2 `api.js` (copy-paste ready)

```js
const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';
// Next.js hole: process.env.NEXT_PUBLIC_API_URL

async function request(path, { params, method = 'GET', body, signal } = {}) {
  const qs = params
    ? '?' + new URLSearchParams(
        Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
      )
    : '';
  const res = await fetch(`${BASE}${path}${qs}`, {
    method,
    signal,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error?.message || `Request failed (${res.status})`);
  }
  return json; // { success, data, meta }
}

export const api = {
  categories: (catId) => request('/categories', { params: { cat_id: catId } }),

  search: (q, opts = {}) => request('/products/search', { params: { q, ...opts } }),
  byCategory: (catId, opts = {}) =>
    request('/products/category', { params: { cat_id: catId, ...opts } }),

  superProducts: (opts) => request('/products/super', { params: opts }),
  bestSellers: (opts) => request('/deals/best-sellers', { params: opts }),
  todayDeals: (opts) => request('/deals/today', { params: opts }),
  topProducts: (page = 1, limit = 20) => request('/products/top', { params: { page, limit } }),

  imgSearchByUrl: (imgUrl, opts = {}) =>
    request('/products/img-search', { params: { img_url: imgUrl, ...opts } }),
  imgSearchByBase64: (img_base64, opts = {}) =>
    request('/products/img-search', { method: 'POST', body: { img_base64, ...opts } }),

  product: (id, language = 'en') => request(`/products/${id}`, { params: { language } }),
  shipping: (id, province, quantity, weight) =>
    request(`/products/${id}/shipping`, { params: { province, quantity, weight } }),
};
```

### 7.3 Page onujayi kon API

| Page / Feature | API |
|---|---|
| Home page (infinite scroll) | `api.topProducts(page)` |
| Home "Today's Deals" section | `api.todayDeals()` |
| Home "Best Sellers" section | `api.bestSellers({ limit: 20 })` |
| Home "Super Products" section | `api.superProducts({ limit: 20 })` |
| Category menu | `api.categories()` → `api.categories(id)` |
| Category page | `api.byCategory(catId, { page, sort })` |
| Search page | `api.search(q, { page, sort })` |
| Image search | `api.imgSearchByUrl()` / `api.imgSearchByBase64()` |
| Product page | `api.product(id)` |

### 7.4 Example: infinite scroll (React)

```jsx
import { useEffect, useState } from 'react';
import { api } from './api';

export function HomeFeed() {
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(true);
  const [loading, setLoading] = useState(false);

  async function loadMore() {
    if (loading || !hasNext) return;
    setLoading(true);
    try {
      const { data, meta } = await api.topProducts(page, 20);
      setItems((prev) => [...prev, ...data]);
      setHasNext(meta.hasNext);
      setPage((p) => p + 1);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadMore(); }, []); // first load

  return (
    <>
      <div className="grid">
        {items.map((p) => (
          <a key={p.id} href={`/product/${p.id}`}>
            <img src={p.image} alt={p.title} loading="lazy" />
            <h3>{p.title}</h3>
            <p>¥{p.price}</p>
          </a>
        ))}
      </div>
      {hasNext && <button onClick={loadMore} disabled={loading}>Load more</button>}
    </>
  );
}
```

### 7.5 Example: search with debounce

```js
let timer;
export function onSearchInput(value, setResults) {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (!value.trim()) return setResults([]);
    const { data } = await api.search(value.trim(), { limit: 10 });
    setResults(data);
  }, 400); // 400ms por search (API call kom hoy)
}
```

### 7.6 Example: image search (file upload, auto compress)

Server e JPEG max ~100KB nei, tai upload er age browser e compress kora lagbe:

```js
// File -> resized JPEG base64 (<= ~90KB)
export async function fileToCompressedBase64(file, maxBytes = 90 * 1024) {
  const img = await createImageBitmap(file);
  let scale = Math.min(1, 800 / Math.max(img.width, img.height));
  let quality = 0.8;

  for (let i = 0; i < 8; i++) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const base64 = dataUrl.split(',')[1];
    if (base64.length * 0.75 <= maxBytes) return base64;

    quality = Math.max(0.4, quality - 0.1);
    scale *= 0.85;
  }
  throw new Error('Image compress kora gelo na, chhoto image dao');
}

// <input type="file" accept="image/*" onChange={handleFile} />
async function handleFile(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const base64 = await fileToCompressedBase64(file);
  const { data } = await api.imgSearchByBase64(base64);
  console.log(data); // similar products
}
```

### 7.7 Frontend e kichu tips

- **Image:** `p.image` URL direct `<img>` e use kora jay (`loading="lazy"` dao). Kono image na load hole fallback placeholder rakho.
- **Price:** CNY → BDT convert kore dekhao (nijer rate/margin diye).
- **Null check:** `rating`, `salesCount`, `moq` null hote pare.
- **Loading/error state:** `502` (TMAPI problem) ar `429` (rate limit) handle koro. Retry button rakho.
- **Product details er `title`:** `language=en` diye English pabe. `zh` chaile `language=zh`.

---

## 8. Curated list kivabe kaj kore

1. Daily (default 00:05, `APP_TIMEZONE`) ba prothom request e server `CURATED_SEEDS` er prottiti keyword er jonno `sort=sales` diye `CURATED_PAGES_PER_SEED` page tane.
2. Duplicate bad dey, prottiti product er **quality score** hishab kore:
   rating (30%) + sales (30%) + repurchase rate (20%) + shop quality: factory/super factory/powerful seller/years (12%) + 48h shipping & free shipping (8%).
3. 4 ta list banay:
   - `super`: rating >= `CURATED_MIN_RATING` + score onujayi top 100 (ek category theke beshi na ashe, tai per-seed cap ache)
   - `best_sellers`: sales count onujayi top 100
   - `today`: super er top 40 theke date-seed diye 20 ta
   - `top`: shob seed theke round-robin mix, 200 ta (home feed)
4. DB (`curated_lists` table) te save hoy. Request e shudhu DB theke pore => **0 TMAPI call**.
5. Aj er list na thakle purono list dekhay + background e refresh (fail hole 10 min por abar try).

Category/keyword change korte `CURATED_SEEDS` env e Chinese keyword dao, e.g.
`CURATED_SEEDS=女装,男装,手机壳,耳机,充电器` ar `POST /api/admin/refresh` call koro.

---

## 9. Troubleshooting

| Problem | Karon / Solution |
|---|---|
| `502 UPSTREAM_ERROR` | TMAPI error. `error.details` dekho; apikey, credit/balance, parameter check koro |
| `TMAPI_API_KEY is not set` | Render Environment e key dao, redeploy |
| `/api/products/super` prothombar slow | Prothom build (24 call) cholche. `/api/admin/refresh` age call kore rakho |
| `CORS error` browser e | `CORS_ORIGINS` e frontend domain (https:// shoho, trailing `/` chara) dao |
| DB `ECONNREFUSED` / SSL error | Internal URL use koro ba `DATABASE_SSL=true/false` set koro |
| Image search e `413` | Image 100KB er beshi. 7.6 er compress function use koro |
| Image search e kichu pay na | Non-Alibaba URL hole server convert kore; URL public ar direct image file hote hobe |
| Render e prothom request slow | Free plan sleep theke uthche (cold start) |

---

## 10. Security checklist

- ✅ TMAPI apikey shudhu server er env e, frontend e kokhono na
- ✅ `helmet`, rate limit, CORS whitelist (production e `CORS_ORIGINS` set koro)
- ✅ Admin route `x-admin-key` diye protected
- ✅ `.env` `.gitignore` e ache, GitHub e push korona
- ✅ Input validation (id numeric, sort/language whitelist, image size limit)

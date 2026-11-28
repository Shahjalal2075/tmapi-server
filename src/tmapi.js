const axios = require('axios');
const cfg = require('./config');

class UpstreamError extends Error {
  constructor(message, { status, code, body } = {}) {
    super(message);
    this.name = 'UpstreamError';
    this.upstream = true;
    this.upstreamStatus = status;
    this.upstreamCode = code;
    this.body = body;
  }
}

const http = axios.create({
  baseURL: cfg.tmapi.baseUrl,
  timeout: cfg.tmapi.timeoutMs,
  headers: { apikey: cfg.tmapi.apiKey },
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (o) =>
  Object.fromEntries(
    Object.entries(o || {}).filter(([, v]) => v !== undefined && v !== null && v !== '')
  );
const pick = (o, keys) => clean(Object.fromEntries(keys.map((k) => [k, o[k]])));

async function call(method, url, { params, data } = {}) {
  if (!cfg.tmapi.apiKey) throw new UpstreamError('TMAPI_API_KEY is not set on the server');

  let lastErr;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await http.request({ method, url, params: clean(params), data });
      const body = res.data;
      if (!body || body.code !== 200) {
        throw new UpstreamError(body?.msg || 'Unexpected response from TMAPI', {
          status: res.status,
          code: body?.code,
          body,
        });
      }
      return body.data;
    } catch (err) {
      if (err instanceof UpstreamError) throw err;
      const status = err.response?.status;
      const body = err.response?.data;
      lastErr = new UpstreamError(body?.msg || err.message, {
        status,
        code: body?.code ?? status,
        body,
      });
      const retryable = !status || status >= 500; // network error / 5xx
      if (!retryable || attempt === 2) throw lastErr;
      await sleep(500);
    }
  }
  throw lastErr;
}

const KEYWORD_FILTERS = [
  'price_start', 'price_end', 'new_arrival',
  'support_dropshipping', 'free_shipping', 'is_super_factory',
];
const IMAGE_FILTERS = [
  'price_start', 'price_end', 'support_dropshipping',
  'is_factory', 'verified_supplier', 'free_shipping', 'new_arrival',
];

/** language = zh  -> /1688/search/items,  baki language -> /1688/global/search/items */
function searchKeyword(p) {
  const base = {
    page: p.page,
    page_size: p.pageSize,
    keyword: p.keyword,
    sort: p.sort,
    ...pick(p, KEYWORD_FILTERS),
  };
  if (p.language === 'zh') {
    return call('GET', '/1688/search/items', { params: base });
  }
  return call('GET', '/1688/global/search/items', {
    params: { ...base, language: p.language, cat_id: p.cat_id },
  });
}

function categoryItems(p) {
  return call('GET', '/1688/category/items/v2', {
    params: {
      language: p.language,
      cat_id: p.cat_id,
      page: p.page,
      page_size: p.pageSize,
      sort: p.sort,
      ...pick(p, KEYWORD_FILTERS),
    },
  });
}

function categoryInfo({ cat_id }) {
  return call('GET', '/1688/category/info', { params: { cat_id } });
}

function convertImage({ url, img_base64 }) {
  return call('POST', '/1688/tools/image/convert_url', {
    data: clean({ url, img_base64, search_api_endpoint: '/global/search/image/v2' }),
  });
}

function searchImage(p) {
  return call('GET', '/1688/global/search/image/v2', {
    params: {
      language: p.language,
      img_url: p.img_url,
      page: p.page,
      page_size: p.pageSize,
      sort: p.sort,
      ...pick(p, IMAGE_FILTERS),
    },
  });
}

function itemDetail({ item_id, language }) {
  return call('GET', '/1688/item_detail', { params: { item_id, language } });
}

function shippingFee({ item_id, province, total_quantity, total_weight }) {
  return call('GET', '/1688/item/shipping', {
    params: { item_id, province, total_quantity, total_weight },
  });
}

module.exports = {
  UpstreamError, searchKeyword, categoryItems, categoryInfo,
  convertImage, searchImage, itemDetail, shippingFee,
};

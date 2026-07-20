/**
 * ROKSH shopservice HTTP API (shop.aldi.hu backend). Used instead of scraping the Angular shell.
 */

import { ALDI_HU_ORIGIN } from './constants';

export const ROKSH_SHOPSERVICE_BASE = 'https://shopservice.roksh.com';
export const ROKSH_PROVIDER_CODE = 'aldi';

const JSON_HEADERS = {
  Origin: ALDI_HU_ORIGIN,
  Referer: `${ALDI_HU_ORIGIN}/`,
  Accept: 'application/json',
  'User-Agent':
    process.env.RETAIL_FETCH_USER_AGENT?.trim() ||
    'WhatsForTonight/0.1 (Aldi HU catalog; shopservice.roksh.com)',
} as const;

export type RokshCategoryNode = {
  CategoryID: number;
  CategoryName: string;
  ProgID: string | null;
  ParentCategoryID: number | null;
  IsLeaf: boolean;
  ChildList: RokshCategoryNode[];
};

export async function fetchFullCategoryList(): Promise<RokshCategoryNode[]> {
  const url = `${ROKSH_SHOPSERVICE_BASE}/category/GetFullCategoryList?providerCode=${encodeURIComponent(
    ROKSH_PROVIDER_CODE
  )}&isOwnWebshop=false`;
  const res = await fetch(url, { headers: JSON_HEADERS });
  if (!res.ok) {
    throw new Error(`GetFullCategoryList failed: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as RokshCategoryNode[];
}

export type RokshCategoryProduct = Record<string, unknown>;

export async function fetchCategoryProductList(progId: string): Promise<RokshCategoryProduct[]> {
  const params = new URLSearchParams({
    progId,
    firstLoadProductListResultNum: '5000',
    listResultProductNum: '5000',
    providerCode: ROKSH_PROVIDER_CODE,
  });
  const url = `${ROKSH_SHOPSERVICE_BASE}/productlist/CategoryProductList?${params}`;
  const res = await fetch(url, {
    headers: {
      ...JSON_HEADERS,
      Accept: 'application/octet-stream',
    },
  });
  if (!res.ok) {
    throw new Error(`CategoryProductList failed (${progId}): ${res.status} ${await res.text()}`);
  }
  const j = (await res.json()) as {
    ProductListResults?: Array<{
      ProductQueryResultDto?: {
        ProductList?: RokshCategoryProduct[];
        TotalItems?: number;
        TotalPages?: number;
        Page?: number;
      };
    }>;
  };
  const dto = j.ProductListResults?.[0]?.ProductQueryResultDto;
  const list = dto?.ProductList ?? [];
  return list;
}

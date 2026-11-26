// Đồng bộ pull request với database "Công việc" trên Notion.
// - PR mở / mở lại / hết nháp  -> Trạng thái "Chờ review", ghi link PR
// - PR nháp                     -> Trạng thái "Đang làm", ghi link PR
// - PR merge                    -> Trạng thái "Xong"
// - PR đóng không merge         -> chỉ ghi log, không đổi trạng thái
// Không bao giờ kéo trạng thái lùi (ví dụ việc đã Xong thì không về Chờ review).
// Mã công việc (HV-123) lấy từ tiêu đề PR, tên nhánh và nội dung PR.

const env = process.env;
const NOTION_API = (env.NOTION_API_BASE || "https://api.notion.com").replace(/\/$/, "");
const NOTION_VERSION = "2022-06-28";
const STATUS_PROP = env.NOTION_STATUS_PROP || "Trạng thái";
const URL_PROP = env.NOTION_URL_PROP || "GitHub PR/Issue";
const ID_PROP = env.NOTION_ID_PROP || "Mã";

const RANK = {
  "Backlog": 0,
  "Cần làm": 1,
  "Đang làm": 2,
  "Bị chặn": 2,
  "Chờ review": 3,
  "Xong": 4,
  "Huỷ": 4,
};

export function extractTaskNumbers(...texts) {
  const found = new Set();
  for (const text of texts) {
    if (!text) continue;
    for (const m of String(text).matchAll(/\bHV-(\d{1,7})\b/gi)) {
      found.add(Number(m[1]));
    }
  }
  return [...found].sort((a, b) => a - b);
}

export function targetStatus({ action, merged, draft }) {
  if (action === "closed") return merged ? "Xong" : null;
  if (draft) return "Đang làm";
  if (["opened", "reopened", "ready_for_review", "edited", "synchronize"].includes(action)) {
    return "Chờ review";
  }
  return null;
}

export function shouldMove(current, target) {
  if (!target || current === target) return false;
  if (current === "Huỷ") return false;
  const from = RANK[current] ?? 0;
  const to = RANK[target] ?? 0;
  return to >= from;
}

async function notion(path, { method = "GET", body } = {}, attempt = 1) {
  const res = await fetch(`${NOTION_API}${path}`, {
    method,
    headers: {
      "Authorization": `Bearer ${env.NOTION_TOKEN}`,
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 429 && attempt <= 3) {
    const wait = Number(res.headers.get("retry-after") || 1) * 1000;
    await new Promise((r) => setTimeout(r, wait));
    return notion(path, { method, body }, attempt + 1);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Notion ${method} ${path} -> ${res.status}: ${data.message || JSON.stringify(data)}`);
  }
  return data;
}

async function findTask(dbId, number) {
  const data = await notion(`/v1/databases/${dbId}/query`, {
    method: "POST",
    body: { filter: { property: ID_PROP, unique_id: { equals: number } }, page_size: 1 },
  });
  return data.results?.[0] || null;
}

export async function run() {
  const numbers = extractTaskNumbers(env.PR_TITLE, env.PR_BRANCH, env.PR_BODY);
  if (numbers.length === 0) {
    console.log("Không thấy mã HV-xxx trong tiêu đề, nhánh hay nội dung PR. Bỏ qua.");
    return 0;
  }
  if (!env.NOTION_TOKEN || !env.NOTION_TASKS_DB_ID) {
    console.log("::warning::Chưa cấu hình NOTION_TOKEN hoặc NOTION_TASKS_DB_ID. Bỏ qua đồng bộ Notion.");
    return 0;
  }

  const target = targetStatus({
    action: env.PR_ACTION,
    merged: env.PR_MERGED === "true",
    draft: env.PR_DRAFT === "true",
  });

  let failures = 0;
  for (const n of numbers) {
    const code = `HV-${n}`;
    try {
      const page = await findTask(env.NOTION_TASKS_DB_ID, n);
      if (!page) {
        console.log(`::warning::Không tìm thấy ${code} trong database Công việc.`);
        continue;
      }
      const current = page.properties?.[STATUS_PROP]?.status?.name ?? null;
      const props = {};
      if (env.PR_URL && page.properties?.[URL_PROP]?.url !== env.PR_URL) {
        props[URL_PROP] = { url: env.PR_URL };
      }
      if (shouldMove(current, target)) {
        props[STATUS_PROP] = { status: { name: target } };
      }
      if (Object.keys(props).length === 0) {
        console.log(`${code}: không cần thay đổi (trạng thái hiện tại: ${current}).`);
        continue;
      }
      await notion(`/v1/pages/${page.id}`, { method: "PATCH", body: { properties: props } });
      const moved = props[STATUS_PROP] ? `${current} -> ${target}` : `giữ ${current}`;
      console.log(`${code}: đã cập nhật (${moved}).`);
    } catch (err) {
      failures += 1;
      console.log(`::error::${code}: ${err.message}`);
    }
  }
  return failures ? 1 : 0;
}

import { pathToFileURL } from "node:url";

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().then((code) => process.exit(code)).catch((err) => {
    console.log(`::error::${err.message}`);
    process.exit(1);
  });
}

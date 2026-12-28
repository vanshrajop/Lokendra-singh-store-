import { getDatabase } from "@netlify/database";
import crypto from "node:crypto";

const db = getDatabase();

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const secret = () => process.env.ADMIN_TOKEN_SECRET;
const adminEmail = () => (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const adminPassword = () => process.env.ADMIN_PASSWORD || "";

function b64url(value) {
  return Buffer.from(value).toString("base64url");
}

function makeToken(email) {
  const payload = b64url(JSON.stringify({ sub: email, exp: Date.now() + 12 * 60 * 60 * 1000 }));
  const sig = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyToken(request) {
  const auth = request.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return false;
  const token = auth.slice(7);
  const [payload, sig] = token.split(".");
  if (!payload || !sig || !secret()) return false;
  const expected = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return data.sub === adminEmail() && data.exp > Date.now();
  } catch {
    return false;
  }
}

async function ensureSchema() {
  await db.sql`
    CREATE TABLE IF NOT EXISTS orders (
      order_id TEXT PRIMARY KEY,
      user_email TEXT NOT NULL,
      items JSONB NOT NULL,
      total NUMERIC(12,2) NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'New',
      order_date TEXT,
      address TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
}

async function ensureStoreSchema() {
  await db.sql`
    CREATE TABLE IF NOT EXISTS store_config (
      config_key TEXT PRIMARY KEY,
      config JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
}

export default async (request) => {
  try {
    await ensureSchema();
    await ensureStoreSchema();

    const url = new URL(request.url);
    const action = url.searchParams.get("action") || "";

    if (request.method === "POST" && action === "admin-login") {
      if (!adminEmail() || !adminPassword() || !secret()) {
        return json({ error: "Admin environment variables are not configured." }, 500);
      }
      const body = await request.json().catch(() => ({}));
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (email !== adminEmail() || password !== adminPassword()) {
        return json({ error: "Wrong admin email or password." }, 401);
      }
      return json({ token: makeToken(email) });
    }

    if (action === "store" && request.method === "GET") {
      const rows = await db.sql`
        SELECT config FROM store_config WHERE config_key = 'main' LIMIT 1
      `;
      const store = rows.length ? rows[0].config : { products: [], logo: null };
      return json({ store });
    }

    if (action === "store" && request.method === "POST") {
      if (!verifyToken(request)) return json({ error: "Unauthorized." }, 401);
      const body = await request.json().catch(() => ({}));
      const products = Array.isArray(body.products) ? body.products : [];
      const logo = body.logo || null;
      const store = { products, logo };
      await db.sql`
        INSERT INTO store_config (config_key, config, updated_at)
        VALUES ('main', ${JSON.stringify(store)}::jsonb, NOW())
        ON CONFLICT (config_key) DO UPDATE SET
          config = EXCLUDED.config, updated_at = NOW()
      `;
      return json({ ok: true, store });
    }

    if (action === "list") {
      if (!verifyToken(request)) return json({ error: "Unauthorized." }, 401);
      const rows = await db.sql`
        SELECT order_id AS id, user_email AS "user", address, items, total, status,
               order_date AS date, created_at AS "createdAt"
        FROM orders
        ORDER BY created_at DESC
      `;
      return json({ orders: rows.map(r => ({ ...r, total: Number(r.total) })) });
    }

    if (action === "my-orders" && request.method === "GET") {
      const email = String(url.searchParams.get("email") || "").trim().toLowerCase();
      if (!email) return json({ error: "Email is required." }, 400);
      const rows = await db.sql`
        SELECT order_id AS id, user_email AS "user", address, items, total, status,
               order_date AS date, created_at AS "createdAt"
        FROM orders
        WHERE LOWER(user_email) = ${email}
        ORDER BY created_at DESC
      `;
      return json({ orders: rows.map(r => ({ ...r, total: Number(r.total) })) });
    }

    if (request.method === "POST" && action === "import") {
      if (!verifyToken(request)) return json({ error: "Unauthorized." }, 401);
      const body = await request.json().catch(() => ({}));
      const orders = Array.isArray(body.orders) ? body.orders : [];
      for (const o of orders) {
        if (!o?.id || !o?.user) continue;
        await db.sql`
          INSERT INTO orders
            (order_id, user_email, items, total, status, order_date, created_at, updated_at)
          VALUES
            (${String(o.id)}, ${String(o.user)}, ${JSON.stringify(o.items || [])}::jsonb,
             ${Number(o.total || 0)}, ${String(o.status || "New")},
             ${String(o.date || "")}, ${o.createdAt ? new Date(o.createdAt) : new Date()}, NOW())
          ON CONFLICT (order_id) DO UPDATE SET
            user_email = EXCLUDED.user_email,
            items = EXCLUDED.items,
            total = EXCLUDED.total,
            status = EXCLUDED.status,
            order_date = EXCLUDED.order_date,
            updated_at = NOW()
        `;
      }
      return json({ imported: orders.length });
    }

    if (request.method === "POST" && !action) {
      const body = await request.json().catch(() => ({}));
      const o = body.order;
      if (!o?.id || !o?.user || !Array.isArray(o.items) || !String(o.address || "").trim()) {
        return json({ error: "Delivery address is required." }, 400);
      }
      await db.sql`
        INSERT INTO orders
          (order_id, user_email, address, items, total, status, order_date, created_at, updated_at)
        VALUES
          (${String(o.id)}, ${String(o.user)}, ${String(o.address).trim()}, ${JSON.stringify(o.items)}::jsonb,
           ${Number(o.total || 0)}, ${String(o.status || "New")},
           ${String(o.date || "")}, ${o.createdAt ? new Date(o.createdAt) : new Date()}, NOW())
        ON CONFLICT (order_id) DO NOTHING
      `;
      return json({ ok: true, order: o }, 201);
    }

    if (request.method === "PATCH" && action === "status") {
      if (!verifyToken(request)) return json({ error: "Unauthorized." }, 401);
      const body = await request.json().catch(() => ({}));
      const allowed = new Set(["New", "Packed", "Collected"]);
      if (!body.id || !allowed.has(body.status)) {
        return json({ error: "Invalid order status." }, 400);
      }
      await db.sql`
        UPDATE orders
        SET status = ${String(body.status)}, updated_at = NOW()
        WHERE order_id = ${String(body.id)}
      `;
      return json({ ok: true });
    }

    return json({ error: "Not found." }, 404);
  } catch (error) {
    console.error(error);
    return json({ error: "Server error. Check Netlify Function logs." }, 500);
  }
};

import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import crypto from "node:crypto";

const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
const SUFFIX = Date.now().toString(36).slice(-5);

function decryptSecret(payload) {
  const key = crypto.createHash("sha256").update(process.env.TENANT_ENCRYPTION_KEY.trim()).digest();
  const [ivB64, tagB64, dataB64] = payload.split(":");
  const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  d.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([d.update(Buffer.from(dataB64, "base64")), d.final()]).toString("utf8");
}

function cookieHeader(res) {
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  return setCookies.map((c) => c.split(";")[0]).join("; ");
}

function mergeCookies(existing, res) {
  const map = new Map();
  for (const part of existing.split(/;\s*/).filter(Boolean)) {
    const i = part.indexOf("=");
    if (i > 0) map.set(part.slice(0, i), part.slice(i + 1));
  }
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const c of setCookies) {
    const kv = c.split(";")[0];
    const i = kv.indexOf("=");
    if (i > 0) map.set(kv.slice(0, i), kv.slice(i + 1));
  }
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

let ipOctet = 10;

async function registerShop({ name, slug, email, phone, upiId = "" }) {
  const ip = `198.51.100.${ipOctet++}`;
  const res = await fetch(`${BASE}/api/tenants/register`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({
      shop: {
        name,
        slug,
        phone,
        placeType: "Restaurant",
        address: "123 Test Street",
        city: "Chennai",
        pinCode: "600001",
        billPrefix: "TST",
        serviceChargePct: 0,
        upiId,
      },
      account: {
        name: "Test Owner",
        email,
        password: "Password123",
      },
    }),
  });
  const json = await res.json();
  assert.equal(res.status, 200, `register ${slug} failed: ${JSON.stringify(json)}`);
  return json;
}

async function loginShop(email, password = "Password123") {
  const res = await fetch(`${BASE}/api/tenants/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, remember: false }),
  });
  const json = await res.json();
  assert.equal(res.status, 200, `login ${email} failed: ${JSON.stringify(json)}`);
  return cookieHeader(res);
}

const createdSlugs = [];

test.after(async () => {
  if (!createdSlugs.length) return;
  const master = new pg.Pool({ connectionString: process.env.MASTER_DATABASE_URL || process.env.DATABASE_URL });
  try {
    for (const slug of createdSlugs) {
      const r = await master.query("SELECT id, neon_project_id, neon_branch_id, neon_db_name FROM tenants WHERE slug = $1", [slug]);
      const row = r.rows[0];
      if (row && process.env.NEON_API_KEY && row.neon_project_id && row.neon_branch_id && row.neon_db_name) {
        await fetch(
          `https://console.neon.tech/api/v2/projects/${encodeURIComponent(row.neon_project_id)}/branches/${encodeURIComponent(row.neon_branch_id)}/databases/${encodeURIComponent(row.neon_db_name)}`,
          {
            method: "DELETE",
            headers: { authorization: `Bearer ${process.env.NEON_API_KEY}` },
          },
        ).catch(() => {});
      }
      await master.query("DELETE FROM tenants WHERE slug = $1", [slug]);
    }
  } finally {
    await master.end();
  }
});

test("1 & 4. New shop with no UPI ID has empty UPI in DB and settings API (never demo UPI)", async () => {
  const slug = `test-noupi-${SUFFIX}`;
  const email = `noupi-${SUFFIX}@example.com`;
  createdSlugs.push(slug);

  await registerShop({ name: "No UPI Shop", slug, email, phone: "9876500001", upiId: "" });
  const cookie = await loginShop(email);

  const settingsRes = await fetch(`${BASE}/api/counter/settings`, {
    headers: { cookie, "x-tenant-slug": slug },
  });
  assert.equal(settingsRes.status, 200);
  const settings = await settingsRes.json();

  assert.equal(settings.payments.upiId, "");
  assert.equal(settings.payments.payeeName, "");
  assert.equal(settings.payments.methods.upi, false);
  assert.notEqual(settings.payments.upiId, "abcrestaurant@okhdfcbank");
  assert.equal(settings.shopName, "No UPI Shop");

  // Also verify directly in the tenant's Neon DB
  const master = new pg.Pool({ connectionString: process.env.MASTER_DATABASE_URL || process.env.DATABASE_URL });
  const row = (await master.query("SELECT db_url_enc FROM tenants WHERE slug = $1", [slug])).rows[0];
  const tp = new pg.Pool({ connectionString: decryptSecret(row.db_url_enc) });
  const dbPay = (await tp.query("SELECT value FROM app_settings WHERE key = 'payments'")).rows[0];
  assert.equal(dbPay?.value?.upiId ?? "", "");
  await tp.end();
  await master.end();
});

test("2. New shop with owner-entered UPI ID saves that exact UPI", async () => {
  const slug = `test-withupi-${SUFFIX}`;
  const email = `withupi-${SUFFIX}@example.com`;
  createdSlugs.push(slug);

  await registerShop({ name: "Exact UPI Shop", slug, email, phone: "9876500002", upiId: "exactshop@okaxis" });
  const cookie = await loginShop(email);

  const settingsRes = await fetch(`${BASE}/api/counter/settings`, {
    headers: { cookie, "x-tenant-slug": slug },
  });
  const settings = await settingsRes.json();
  assert.equal(settings.payments.upiId, "exactshop@okaxis");
  assert.equal(settings.payments.payeeName, "Exact UPI Shop");
  assert.equal(settings.payments.methods.upi, true);
});

test("3. Two shops created in a row do not inherit each other's UPI, name, or phone", async () => {
  const slugA = `test-shopa-${SUFFIX}`;
  const emailA = `shopa-${SUFFIX}@example.com`;
  const slugB = `test-shopb-${SUFFIX}`;
  const emailB = `shopb-${SUFFIX}@example.com`;
  createdSlugs.push(slugA, slugB);

  await registerShop({ name: "First Shop Alpha", slug: slugA, email: emailA, phone: "9111111111", upiId: "alpha@okicici" });
  await registerShop({ name: "Second Shop Beta", slug: slugB, email: emailB, phone: "9222222222", upiId: "" });

  const cookieB = await loginShop(emailB);
  const resB = await fetch(`${BASE}/api/counter/settings`, {
    headers: { cookie: cookieB, "x-tenant-slug": slugB },
  });
  const settingsB = await resB.json();

  assert.equal(settingsB.shopName, "Second Shop Beta");
  assert.equal(settingsB.receipt.name, "Second Shop Beta");
  assert.equal(settingsB.receipt.phone, "9222222222");
  assert.equal(settingsB.payments.upiId, "");
  assert.notEqual(settingsB.payments.upiId, "alpha@okicici");
  assert.notEqual(settingsB.payments.upiId, "abcrestaurant@okhdfcbank");
});

test("5. Live UPI payment/settings blocked with clear error when no UPI ID is set", async () => {
  const slug = `test-liveguard-${SUFFIX}`;
  const email = `liveguard-${SUFFIX}@example.com`;
  createdSlugs.push(slug);

  await registerShop({ name: "Live Guard Shop", slug, email, phone: "9333333333", upiId: "" });
  let cookie = await loginShop(email);

  // Attempt to enable live mode with UPI ON and empty upiId -> must be rejected
  const badSave = await fetch(`${BASE}/api/counter/settings`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie, "x-tenant-slug": slug },
    body: JSON.stringify({
      action: "save-payments",
      payments: { live: true, upiId: "", payeeName: "", methods: { upi: true, card: true, cash: true } },
    }),
  });
  assert.equal(badSave.status, 400);
  const badJson = await badSave.json();
  assert.match(badJson.error, /UPI ID/i);

  // Enable live mode with Cash ON and UPI OFF (no UPI ID set), then add a dish & try takeaway UPI -> blocked
  const okSave = await fetch(`${BASE}/api/counter/settings`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie, "x-tenant-slug": slug },
    body: JSON.stringify({
      action: "save-payments",
      payments: { live: true, upiId: "", payeeName: "", methods: { upi: false, card: false, cash: true } },
    }),
  });
  cookie = mergeCookies(cookie, okSave);
  assert.equal(okSave.status, 200);

  const catRes = await fetch(`${BASE}/api/counter/menu`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie, "x-tenant-slug": slug },
    body: JSON.stringify({ action: "add-category", name: "Mains" }),
  });
  assert.equal(catRes.status, 200);
  const menuAfterCat = await catRes.json();
  const catId = menuAfterCat.id;

  const dishRes = await fetch(`${BASE}/api/counter/menu`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie, "x-tenant-slug": slug },
    body: JSON.stringify({ action: "add-dish", dish: { categoryId: catId, name: "Veg Biryani", price: 120, isVeg: true } }),
  });
  assert.equal(dishRes.status, 200);
  const menuAfterDish = await dishRes.json();
  const itemId = menuAfterDish.id;

  const payBlocked = await fetch(`${BASE}/api/counter/takeaway`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie, "x-tenant-slug": slug },
    body: JSON.stringify({ action: "place", lines: { [itemId]: 1 }, method: "upi" }),
  });
  assert.equal(payBlocked.status, 400);
  const payBlockedJson = await payBlocked.json();
  assert.match(payBlockedJson.error, /UPI/i);
});

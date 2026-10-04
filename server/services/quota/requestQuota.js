import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { env } from "../../config/env.js";

const COOKIE_NAME = "codarox_vid";
const stateFile = path.join(env.projectRoot, ".data", "quota-state.json");
const persisted = new Map();
const pending = new Map();
const burstAttempts = new Map();
const ipAttempts = new Map();
let saveTimer = null;

const scopes = Object.freeze({
  chat: {
    limit: env.publicChatLimit,
    windowMs: env.publicQuotaWindowHours * 60 * 60 * 1000,
    burstLimit: env.publicChatBurstLimit,
    burstWindowMs: env.publicChatBurstWindowSeconds * 1000,
    ipLimit: env.publicIpChatLimit,
  },
  image: {
    limit: env.publicImageLimit,
    windowMs: env.publicQuotaWindowHours * 60 * 60 * 1000,
    burstLimit: env.publicImageBurstLimit,
    burstWindowMs: env.publicImageBurstWindowSeconds * 1000,
    ipLimit: env.publicIpImageLimit,
  },
});

function positiveNumber(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function loadState() {
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    for (const scope of Object.keys(scopes)) {
      const records = raw?.[scope];
      if (!records || typeof records !== "object") continue;
      for (const [visitorId, record] of Object.entries(records)) {
        const windowStartedAt = positiveNumber(record?.windowStartedAt, 0);
        const count = Math.floor(positiveNumber(record?.count, 0));
        if (!windowStartedAt || !count) continue;
        persisted.set(`${scope}:${visitorId}`, { windowStartedAt, count });
      }
    }
  } catch {
    // First run, missing file or invalid state: start clean.
  }
}

loadState();

function serializeState() {
  const output = { chat: {}, image: {} };
  const now = Date.now();

  for (const [key, record] of persisted.entries()) {
    const separator = key.indexOf(":");
    const scope = key.slice(0, separator);
    const visitorId = key.slice(separator + 1);
    const config = scopes[scope];
    if (!config) continue;

    if (now >= record.windowStartedAt + config.windowMs) continue;
    if (record.count <= 0) continue;
    output[scope][visitorId] = record;
  }

  return output;
}

function flushState() {
  saveTimer = null;
  try {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    const temp = `${stateFile}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(serializeState()), "utf8");
    fs.renameSync(temp, stateFile);
  } catch (error) {
    console.warn("[Codarox AI] Unable to persist quota state:", error?.message || error);
  }
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(flushState, 150);
  saveTimer.unref?.();
}

function parseCookies(header = "") {
  const result = new Map();
  for (const part of String(header).split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (name) result.set(name, decodeURIComponent(value));
  }
  return result;
}

function validVisitorId(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value || "")
  );
}

function isSecureRequest(req) {
  if (req.secure) return true;
  return String(req.headers["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim()
    .toLowerCase() === "https";
}

export function ensureVisitorIdentity(req, res, next) {
  const cookies = parseCookies(req.headers.cookie);
  let visitorId = cookies.get(COOKIE_NAME) || "";

  if (!validVisitorId(visitorId)) {
    visitorId = randomUUID();
    const secure = isSecureRequest(req) ? "; Secure" : "";
    res.append(
      "Set-Cookie",
      `${COOKIE_NAME}=${encodeURIComponent(visitorId)}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${secure}`
    );
  }

  req.codaroxVisitorId = visitorId;
  next();
}

function recordKey(scope, visitorId) {
  return `${scope}:${visitorId}`;
}

function currentRecord(scope, visitorId, now = Date.now()) {
  const config = scopes[scope];
  const key = recordKey(scope, visitorId);
  const record = persisted.get(key);
  if (!record) return { windowStartedAt: 0, count: 0 };

  if (now >= record.windowStartedAt + config.windowMs) {
    persisted.delete(key);
    scheduleSave();
    return { windowStartedAt: 0, count: 0 };
  }

  return record;
}

function pendingCount(scope, visitorId) {
  let count = 0;
  const prefix = `${scope}:${visitorId}:`;
  for (const key of pending.keys()) {
    if (key.startsWith(prefix)) count += 1;
  }
  return count;
}

function trimAttempts(map, key, windowMs, now) {
  const existing = map.get(key) || [];
  const fresh = existing.filter((timestamp) => now - timestamp < windowMs);
  if (fresh.length) map.set(key, fresh);
  else map.delete(key);
  return fresh;
}

function quotaSnapshot(scope, visitorId, now = Date.now()) {
  const config = scopes[scope];
  const record = currentRecord(scope, visitorId, now);
  const pendingNow = pendingCount(scope, visitorId);
  const used = record.count;
  const reserved = used + pendingNow;
  const resetAt = record.windowStartedAt
    ? new Date(record.windowStartedAt + config.windowMs).toISOString()
    : null;

  return {
    scope,
    used,
    limit: config.limit,
    remaining: Math.max(0, config.limit - reserved),
    resetAt,
    windowHours: env.publicQuotaWindowHours,
  };
}

function retryAfterMsFor(scope, visitorId, now) {
  const config = scopes[scope];
  const record = currentRecord(scope, visitorId, now);
  if (!record.windowStartedAt) return config.windowMs;
  return Math.max(1000, record.windowStartedAt + config.windowMs - now);
}

export function getPublicQuota(visitorId) {
  return {
    chat: quotaSnapshot("chat", visitorId),
    image: quotaSnapshot("image", visitorId),
  };
}

export function reservePublicQuota({ scope, visitorId, ip = "unknown" }) {
  const config = scopes[scope];
  if (!config) throw new Error(`Unknown quota scope: ${scope}`);

  // A limit of 0 disables the corresponding public feature.
  if (config.limit <= 0) {
    return {
      ok: false,
      status: 429,
      error: `${scope === "image" ? "Image generation" : "Chat"} is temporarily disabled for the public beta.`,
      retryAfterMs: config.windowMs,
      quota: quotaSnapshot(scope, visitorId),
    };
  }

  const now = Date.now();
  const visitorKey = `${scope}:${visitorId}`;
  const burst = trimAttempts(burstAttempts, visitorKey, config.burstWindowMs, now);

  if (config.burstLimit > 0 && burst.length >= config.burstLimit) {
    const retryAfterMs = Math.max(1000, config.burstWindowMs - (now - burst[0]));
    return {
      ok: false,
      status: 429,
      error: "Too many requests in a short period. Please try again in a moment.",
      retryAfterMs,
      quota: quotaSnapshot(scope, visitorId, now),
    };
  }

  const ipKey = `${scope}:${String(ip || "unknown")}`;
  const ipWindowMs = env.publicQuotaWindowHours * 60 * 60 * 1000;
  const ipUsed = trimAttempts(ipAttempts, ipKey, ipWindowMs, now);
  if (config.ipLimit > 0 && ipUsed.length >= config.ipLimit) {
    const retryAfterMs = Math.max(1000, ipWindowMs - (now - ipUsed[0]));
    return {
      ok: false,
      status: 429,
      error: "This network has reached the public beta request limit. Please try again later.",
      retryAfterMs,
      quota: quotaSnapshot(scope, visitorId, now),
    };
  }

  const record = currentRecord(scope, visitorId, now);
  const activePending = pendingCount(scope, visitorId);
  if (record.count + activePending >= config.limit) {
    const retryAfterMs = retryAfterMsFor(scope, visitorId, now);
    return {
      ok: false,
      status: 429,
      error: `You have reached your ${config.limit}-request public beta limit for this ${env.publicQuotaWindowHours}-hour window.`,
      retryAfterMs,
      quota: quotaSnapshot(scope, visitorId, now),
    };
  }

  const reservationId = randomUUID();
  pending.set(`${scope}:${visitorId}:${reservationId}`, {
    scope,
    visitorId,
    createdAt: now,
  });
  burst.push(now);
  burstAttempts.set(visitorKey, burst);
  ipUsed.push(now);
  ipAttempts.set(ipKey, ipUsed);

  return {
    ok: true,
    reservationId,
    quota: quotaSnapshot(scope, visitorId, now),
  };
}

export function commitPublicQuota({ scope, visitorId, reservationId }) {
  const reservationKey = `${scope}:${visitorId}:${reservationId}`;
  if (!pending.has(reservationKey)) return quotaSnapshot(scope, visitorId);
  pending.delete(reservationKey);

  const now = Date.now();
  const key = recordKey(scope, visitorId);
  let record = currentRecord(scope, visitorId, now);
  if (!record.windowStartedAt) {
    record = { windowStartedAt: now, count: 0 };
  }
  record = { ...record, count: record.count + 1 };
  persisted.set(key, record);
  scheduleSave();
  return quotaSnapshot(scope, visitorId, now);
}

export function releasePublicQuota({ scope, visitorId, reservationId }) {
  if (reservationId) pending.delete(`${scope}:${visitorId}:${reservationId}`);
  const key = recordKey(scope, visitorId);
  const record = persisted.get(key);
  if (record && record.count <= 0) persisted.delete(key);
  return quotaSnapshot(scope, visitorId);
}

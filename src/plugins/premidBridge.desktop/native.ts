/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { IpcMainInvokeEvent } from "electron";
import http from "http";

export interface IncomingActivity {
    clientId?: string;
    name?: string;
    type?: number;
    details?: string;
    state?: string;
    startTimestamp?: number;
    endTimestamp?: number;
    largeImageKey?: string;
    largeImageText?: string;
    smallImageKey?: string;
    smallImageText?: string;
    buttons?: Array<{ label: string; url: string; }>;
    url?: string;
}

const MAX_BODY_BYTES = 32 * 1024;
const STALE_TIMEOUT_MS = 30_000;

let server: http.Server | null = null;
let currentPort = 0;
let currentToken = "";
let latestSeq = 0;
let latestActivity: IncomingActivity | null = null;
let latestUpdatedAt = 0;

function isAllowedOrigin(origin: string | undefined): boolean {
    if (!origin) return true;
    return (
        origin.startsWith("chrome-extension://") ||
        origin.startsWith("moz-extension://") ||
        origin.startsWith("extension://") ||
        origin.startsWith("edge-extension://")
    );
}

function sendJson(res: http.ServerResponse, status: number, body: Record<string, unknown>, origin?: string) {
    const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
    };
    if (origin && isAllowedOrigin(origin)) {
        headers["Access-Control-Allow-Origin"] = origin;
        headers["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS";
        headers["Access-Control-Allow-Headers"] = "Content-Type, X-Lencord-Token";
    }
    res.writeHead(status, headers);
    res.end(JSON.stringify(body));
}

function readBody(req: http.IncomingMessage): Promise<string> {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks: Buffer[] = [];
        req.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > MAX_BODY_BYTES) {
                reject(new Error("Payload too large"));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
        req.on("error", reject);
    });
}

function isAuthorized(req: http.IncomingMessage): boolean {
    if (!currentToken) return true;
    const provided = req.headers["x-lencord-token"];
    return typeof provided === "string" && provided === currentToken;
}

function setLatest(activity: IncomingActivity | null) {
    latestActivity = activity;
    latestUpdatedAt = activity ? Date.now() : 0;
    latestSeq++;
}

export async function startServer(_e: IpcMainInvokeEvent, port: number, token: string): Promise<{ ok: boolean; error?: string; }> {
    const safePort = Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : 3020;
    currentToken = (token ?? "").trim();

    if (server && currentPort === safePort) {
        return { ok: true };
    }

    await stopServer(_e);

    return new Promise(resolve => {
        const srv = http.createServer(async (req, res) => {
            const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;

            if (!isAllowedOrigin(origin)) {
                sendJson(res, 403, { ok: false, error: "Forbidden origin" });
                return;
            }

            if (req.method === "OPTIONS") {
                sendJson(res, 204, {}, origin);
                return;
            }

            const urlPath = (req.url ?? "/").split("?")[0];

            if (req.method === "GET" && urlPath === "/health") {
                sendJson(res, 200, {
                    ok: true,
                    name: "LencordPreMiDBridge",
                    version: 1,
                    requiresToken: currentToken.length > 0,
                }, origin);
                return;
            }

            if (!isAuthorized(req)) {
                sendJson(res, 401, { ok: false, error: "Invalid token" }, origin);
                return;
            }

            if ((req.method === "POST" && urlPath === "/clear") || (req.method === "DELETE" && urlPath === "/activity")) {
                setLatest(null);
                sendJson(res, 200, { ok: true }, origin);
                return;
            }

            if (req.method === "POST" && urlPath === "/activity") {
                try {
                    const raw = await readBody(req);
                    const parsed = raw ? JSON.parse(raw) : null;
                    if (!parsed || typeof parsed !== "object") {
                        sendJson(res, 400, { ok: false, error: "Invalid activity payload" }, origin);
                        return;
                    }
                    setLatest(parsed as IncomingActivity);
                    sendJson(res, 200, { ok: true }, origin);
                } catch (err) {
                    sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : "Bad request" }, origin);
                }
                return;
            }

            sendJson(res, 404, { ok: false, error: "Not found" }, origin);
        });

        srv.once("error", err => {
            resolve({ ok: false, error: err.message });
        });

        srv.listen(safePort, "127.0.0.1", () => {
            server = srv;
            currentPort = safePort;
            resolve({ ok: true });
        });
    });
}

export async function stopServer(_e: IpcMainInvokeEvent): Promise<void> {
    if (!server) return;
    const srv = server;
    server = null;
    currentPort = 0;
    setLatest(null);
    await new Promise<void>(resolve => srv.close(() => resolve()));
}

export async function pollActivity(_e: IpcMainInvokeEvent, lastSeq: number): Promise<{ seq: number; activity: IncomingActivity | null; } | null> {
    if (latestActivity && latestUpdatedAt > 0 && Date.now() - latestUpdatedAt > STALE_TIMEOUT_MS) {
        setLatest(null);
    }
    if (latestSeq === lastSeq) return null;
    return { seq: latestSeq, activity: latestActivity };
}

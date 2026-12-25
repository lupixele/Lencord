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
    statusDisplayType?: number;
    details?: string;
    detailsUrl?: string;
    state?: string;
    startTimestamp?: number;
    endTimestamp?: number;
    largeImageKey?: string;
    largeImageText?: string;
    largeImageUrl?: string;
    smallImageKey?: string;
    smallImageText?: string;
    smallImageUrl?: string;
    buttons?: Array<{ label: string; url: string; }>;
    url?: string;
}

const WEB_PRESENCE_CLIENT_ID = "1366752683628957767";
const MAX_BODY_BYTES = 256 * 1024;
const CLIENT_TIMEOUT_MS = 30_000;
const STALE_TIMEOUT_MS = 4_500;

let server: http.Server | null = null;
let currentPort = 0;
let currentToken = "";
let latestSeq = 0;
let latestActivity: IncomingActivity | null = null;
let latestUpdatedAt = 0;
let lastActiveClient: { clientId: string; timestamp: number; } | null = null;
const activeStreams = new Set<http.ServerResponse>();

function isAllowedOrigin(origin: string | undefined, port: number): boolean {
    if (!origin) return true;
    return (
        origin.startsWith("chrome-extension://") ||
        origin.startsWith("moz-extension://") ||
        origin.startsWith("extension://") ||
        origin.startsWith("edge-extension://") ||
        origin === `http://localhost:${port}` ||
        origin === `http://127.0.0.1:${port}`
    );
}

function isAllowedHost(host: string | undefined, port: number): boolean {
    if (!host) return true;
    return host === `localhost:${port}` || host === `127.0.0.1:${port}`;
}

function isValidHttpUrl(raw: unknown): raw is string {
    if (typeof raw !== "string") return false;
    try {
        const parsed = new URL(raw);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
        return false;
    }
}

function truncate(str: unknown, max: number): string {
    const s = String(str ?? "").trim();
    return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

function sendJson(res: http.ServerResponse, status: number, body: Record<string, unknown>, origin: string | undefined, port: number) {
    const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
    };
    if (origin && isAllowedOrigin(origin, port)) {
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

// Convert a KanashiiDev/web-presence POST /update-rpc payload into IncomingActivity
function buildFromWebPresence(data: Record<string, any>, now: number): IncomingActivity {
    const dataTitle = String(data.title ?? "").trim();
    const rawArtist = String(data.artist ?? "").trim();
    const artistIsIntentionallyEmpty = !rawArtist || rawArtist === "-1";
    let dataArtist = artistIsIntentionallyEmpty ? "" : rawArtist;
    const dataImage = String(data.image ?? "").trim();
    const dataSource = String(data.source ?? "").trim();
    const dataLink = String(data.link ?? "").trim();

    if (!dataArtist && dataSource) dataArtist = dataSource;

    const s: Record<string, any> = data.settings && typeof data.settings === "object" ? data.settings : {};
    const showArtist = s.showArtist !== false;
    const showSource = s.showSource !== false;
    const showCover = s.showCover !== false;
    const showButtons = s.showButtons !== false;
    const showTimeLeft = Boolean(s.showTimeLeft);

    const isPlay = data.mode === "play";
    const isWatch = data.mode === "watch";

    const rawDisplayType = Number(s.statusDisplayType);
    const statusDisplayType = rawDisplayType === 0 || rawDisplayType === 1 || rawDisplayType === 2 ? rawDisplayType : 1;

    // Large image (fallback to site icon instead of key-default when no cover art is provided)
    let linkHostname = "";
    if (dataLink) {
        try {
            linkHostname = new URL(dataLink).hostname.replace(/^www\./, "");
        } catch {
            // Invalid link URL
        }
    }

    let largeImageKey = linkHostname ? `https://icons.duckduckgo.com/ip3/${encodeURIComponent(linkHostname)}.ico` : "key-default";
    if (s.customCover && s.customCoverUrl) {
        largeImageKey = String(s.customCoverUrl).trim();
    } else if (showCover && dataImage && !dataImage.startsWith("data:")) {
        largeImageKey = dataImage;
    } else if (s.customPlaceholder && s.customPlaceholderUrl) {
        largeImageKey = String(s.customPlaceholderUrl).trim();
    }
    if (largeImageKey.length > 299) {
        largeImageKey = linkHostname ? `https://icons.duckduckgo.com/ip3/${encodeURIComponent(linkHostname)}.ico` : "key-default";
    }

    // Small favicon icon (DuckDuckGo ip3 returns direct HTTP 200 without redirect)
    let smallImageKey: string | undefined;
    let smallImageText: string | undefined;
    let largeImageText: string | undefined;
    if (!artistIsIntentionallyEmpty && showSource && showArtist) {
        largeImageText = dataSource;
    }
    if (!artistIsIntentionallyEmpty && s.showFavIcon && linkHostname) {
        smallImageKey = `https://icons.duckduckgo.com/ip3/${encodeURIComponent(linkHostname)}.ico`;
        smallImageText = dataSource || linkHostname;
        largeImageText = undefined;
    }

    // Buttons (merge incoming + custom buttons, max 2)
    const existingButtons: Array<{ text: string; link: string; }> = Array.isArray(data.buttons)
        ? data.buttons.filter((b: any) => b?.text && String(b.text).trim() && isValidHttpUrl(b.link))
        : [];
    const customButtons = [
        s.customButton1 && s.customButton1Text?.trim() && isValidHttpUrl(s.customButton1Link)
            ? { text: String(s.customButton1Text), link: String(s.customButton1Link) }
            : null,
        s.customButton2 && s.customButton2Text?.trim() && isValidHttpUrl(s.customButton2Link)
            ? { text: String(s.customButton2Text), link: String(s.customButton2Link) }
            : null,
    ];

    let mergedButtons: Array<{ text: string; link: string; }>;
    if (existingButtons.length === 0) {
        mergedButtons = customButtons.filter(Boolean) as Array<{ text: string; link: string; }>;
    } else if (existingButtons.length === 1) {
        const firstCustom = customButtons.find(Boolean);
        mergedButtons = firstCustom ? [existingButtons[0], firstCustom] : existingButtons;
    } else {
        mergedButtons = [customButtons[0] ?? existingButtons[0], customButtons[1] ?? existingButtons[1]];
    }

    let buttons: Array<{ label: string; url: string; }> | undefined;
    let detailsUrl: string | undefined;
    let largeImageUrl: string | undefined;
    let smallImageUrl: string | undefined;

    if (showButtons) {
        const validButtons = mergedButtons
            .filter(b => b?.text && String(b.text).trim() && isValidHttpUrl(b.link))
            .slice(0, 2)
            .map(b => ({ label: truncate(b.text, 32), url: String(b.link) }));

        const sourceButton = isValidHttpUrl(dataLink)
            ? { label: truncate(`Open on ${dataSource || "Source"}`, 32), url: dataLink }
            : null;

        if (validButtons.length === 2) buttons = validButtons;
        else if (validButtons.length === 1 && sourceButton) buttons = [validButtons[0], sourceButton];
        else if (validButtons.length === 1) buttons = validButtons;
        else if (sourceButton) buttons = [sourceButton];

        if (isValidHttpUrl(dataLink)) {
            detailsUrl = dataLink;
            largeImageUrl = dataLink;
            smallImageUrl = dataLink;
        }
    }

    // Timestamps (seconds -> ms)
    const position = Number(data.position) || 0;
    const duration = Number(data.duration) || 0;
    let startTimestamp: number | undefined;
    let endTimestamp: number | undefined;
    if (duration > 0) {
        const nowSeconds = Math.floor(now / 1000);
        startTimestamp = (nowSeconds - position) * 1000;
        if (showTimeLeft) {
            endTimestamp = (nowSeconds + (duration - position)) * 1000;
        }
    }

    return {
        clientId: WEB_PRESENCE_CLIENT_ID,
        name: (showSource && dataSource ? dataSource : showArtist && dataArtist ? dataArtist : "") || "Web Presence",
        type: isPlay ? 0 : isWatch ? 3 : 2,
        statusDisplayType,
        details: dataTitle || undefined,
        detailsUrl,
        state: (showArtist ? dataArtist : dataSource) || undefined,
        startTimestamp,
        endTimestamp,
        largeImageKey,
        largeImageText,
        largeImageUrl,
        smallImageKey,
        smallImageText,
        smallImageUrl,
        buttons,
    };
}

export async function startServer(_e: IpcMainInvokeEvent, port: number, token: string): Promise<{ ok: boolean; error?: string; }> {
    const safePort = Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : 3000;
    currentToken = (token ?? "").trim();

    if (server && currentPort === safePort) {
        return { ok: true };
    }

    await stopServer(_e);

    return new Promise(resolve => {
        const srv = http.createServer(async (req, res) => {
            const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;

            if (!isAllowedHost(req.headers.host, safePort)) {
                sendJson(res, 400, { ok: false, error: "Invalid Host" }, origin, safePort);
                return;
            }

            if (!isAllowedOrigin(origin, safePort)) {
                sendJson(res, 403, { ok: false, error: "Forbidden origin" }, origin, safePort);
                return;
            }

            if (req.method === "OPTIONS") {
                sendJson(res, 204, {}, origin, safePort);
                return;
            }

            const urlPath = (req.url ?? "/").split("?")[0];

            // Compatible with both Web Presence (status/rpcConnected) and our custom bridge
            if (req.method === "GET" && urlPath === "/health") {
                sendJson(res, 200, {
                    ok: true,
                    status: "ok",
                    rpcConnected: true,
                    discordConnected: true,
                    bridgeConnected: false,
                    bridgeClients: 0,
                    reconnectScheduled: false,
                    name: "LencordPreMiDBridge",
                    version: 2,
                    requiresToken: currentToken.length > 0,
                }, origin, safePort);
                return;
            }

            // Persistent keepalive stream: clears activity instantly (<50ms) when the browser closes and OS drops the socket
            if (req.method === "GET" && urlPath === "/events") {
                if (!isAuthorized(req)) {
                    sendJson(res, 401, { ok: false, error: "Invalid token" }, origin, safePort);
                    return;
                }
                const headers: Record<string, string> = {
                    "Content-Type": "text/event-stream",
                    "Cache-Control": "no-store",
                    "Connection": "keep-alive",
                };
                if (origin && isAllowedOrigin(origin, safePort)) {
                    headers["Access-Control-Allow-Origin"] = origin;
                }
                res.writeHead(200, headers);
                res.write(": connected\n\n");
                activeStreams.add(res);
                const ping = setInterval(() => {
                    try {
                        res.write(": ping\n\n");
                    } catch {
                        clearInterval(ping);
                    }
                }, 15_000);
                req.on("close", () => {
                    clearInterval(ping);
                    activeStreams.delete(res);
                    if (activeStreams.size === 0) {
                        lastActiveClient = null;
                        setLatest(null);
                    }
                });
                return;
            }

            if (!isAuthorized(req)) {
                sendJson(res, 401, { ok: false, error: "Invalid token" }, origin, safePort);
                return;
            }

            // KanashiiDev/web-presence: POST /update-rpc
            if (req.method === "POST" && urlPath === "/update-rpc") {
                try {
                    const raw = await readBody(req);
                    const body = raw ? JSON.parse(raw) : null;
                    const data = body?.data;
                    if (!data || typeof data !== "object") {
                        sendJson(res, 400, { error: "Invalid data object" }, origin, safePort);
                        return;
                    }

                    const now = Date.now();
                    const clientId = typeof body?.clientId === "string" && body.clientId ? body.clientId : "unknown";

                    if (lastActiveClient && now - lastActiveClient.timestamp < CLIENT_TIMEOUT_MS && lastActiveClient.clientId !== clientId) {
                        sendJson(res, 200, { success: true, message: "Another Client is Active" }, origin, safePort);
                        return;
                    }

                    lastActiveClient = { clientId, timestamp: now };

                    if (!data.status) {
                        setLatest(null);
                        sendJson(res, 200, { success: true, action: "cleared" }, origin, safePort);
                        return;
                    }

                    setLatest(buildFromWebPresence(data, now));
                    sendJson(res, 200, { success: true, action: "updated" }, origin, safePort);
                } catch (err) {
                    sendJson(res, 400, { error: err instanceof Error ? err.message : "Bad request" }, origin, safePort);
                }
                return;
            }

            // KanashiiDev/web-presence: POST /clear-rpc
            if (req.method === "POST" && urlPath === "/clear-rpc") {
                try {
                    const raw = await readBody(req);
                    const body = raw ? JSON.parse(raw) : {};
                    const clientId = typeof body?.clientId === "string" ? body.clientId : "";

                    if (lastActiveClient && clientId && lastActiveClient.clientId !== clientId && Date.now() - lastActiveClient.timestamp < CLIENT_TIMEOUT_MS) {
                        sendJson(res, 200, { success: true, ignored: true }, origin, safePort);
                        return;
                    }

                    lastActiveClient = null;
                    setLatest(null);
                    sendJson(res, 200, { success: true }, origin, safePort);
                } catch (err) {
                    sendJson(res, 400, { error: err instanceof Error ? err.message : "Bad request" }, origin, safePort);
                }
                return;
            }

            // Generic bridge endpoints: POST /activity, POST /clear, DELETE /activity
            if ((req.method === "POST" && urlPath === "/clear") || (req.method === "DELETE" && urlPath === "/activity")) {
                lastActiveClient = null;
                setLatest(null);
                sendJson(res, 200, { ok: true }, origin, safePort);
                return;
            }

            if (req.method === "POST" && urlPath === "/activity") {
                try {
                    const raw = await readBody(req);
                    const parsed = raw ? JSON.parse(raw) : null;
                    if (!parsed || typeof parsed !== "object") {
                        sendJson(res, 400, { ok: false, error: "Invalid activity payload" }, origin, safePort);
                        return;
                    }
                    setLatest(parsed as IncomingActivity);
                    sendJson(res, 200, { ok: true }, origin, safePort);
                } catch (err) {
                    sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : "Bad request" }, origin, safePort);
                }
                return;
            }

            sendJson(res, 404, { ok: false, error: "Not found" }, origin, safePort);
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
    for (const res of activeStreams) {
        try {
            res.end();
        } catch {
            // Ignore closed stream
        }
    }
    activeStreams.clear();
    lastActiveClient = null;
    setLatest(null);
    await new Promise<void>(resolve => srv.close(() => resolve()));
}

export async function pollActivity(_e: IpcMainInvokeEvent, lastSeq: number): Promise<{ seq: number; activity: IncomingActivity | null; } | null> {
    if (latestActivity && latestUpdatedAt > 0 && Date.now() - latestUpdatedAt > STALE_TIMEOUT_MS) {
        lastActiveClient = null;
        setLatest(null);
    }
    if (latestSeq === lastSeq) return null;
    return { seq: latestSeq, activity: latestActivity };
}

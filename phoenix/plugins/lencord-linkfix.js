// @description Fixes broken embeds for X, Instagram, TikTok, Reddit, Bluesky and more, and strips tracking parameters
// @version 1.0.0
// @author lupixele
// @permissions messages

const settings = phoenix.settings.define({
    xMirror: {
        type: "select",
        title: "X (Twitter) mirror",
        description: "Service that replaces X and Twitter links",
        options: [
            { value: "fxtwitter", label: "FxTwitter (fixupx.com)" },
            { value: "vxtwitter", label: "vxTwitter (fixvx.com)" },
            { value: "fixembed", label: "FixEmbed" },
        ],
        default: "fxtwitter",
    },
    stripTracking: {
        type: "switch",
        title: "Strip tracking parameters",
        description: "Remove utm_*, si, fbclid and other tracking parameters",
        default: true,
    },
    viewStyle: {
        type: "select",
        title: "Embed style",
        description: "Used by mirrors that support it",
        options: [
            { value: "default", label: "Full post" },
            { value: "gallery", label: "Gallery only" },
            { value: "text", label: "Text only" },
            { value: "media", label: "Media only" },
        ],
        default: "default",
    },
});

const COMMON_TRACKING = /^(?:utm_\w+|si|fbclid|gclid|mc_cid|mc_eid)$/i;

const X_HOSTS = {
    "x.com": "fixupx.com",
    "twitter.com": "fxtwitter.com",
    "nitter.net": "fixupx.com",
    "xcancel.com": "fixupx.com",
    "nitter.poast.org": "fixupx.com",
    "nitter.privacyredirect.com": "fixupx.com",
    "nitter.space": "fixupx.com",
    "nitter.tiekoetter.com": "fixupx.com",
    "lightbrd.com": "fixupx.com",
};

const X_VX_HOSTS = { "x.com": "fixvx.com", "twitter.com": "vxtwitter.com" };

const RULES = [
    {
        hosts: X_HOSTS,
        vxHosts: X_VX_HOSTS,
        path: /^\/(?:[A-Za-z0-9_]{1,15}|i(?:\/web)?)\/status(?:es)?\/\d+/,
        tracking: /^(?:s|t|a|ref_src|ref_url)$/i,
        styles: { gallery: "g.", text: "t.", media: "d." },
    },
    {
        hosts: {
            "instagram.com": "kkinstagram.com",
            "www.instagram.com": "kkinstagram.com",
        },
        path: /^\/(?:(?:[\w.]+\/)?(?:p|reels?|tv|share(?:\/(?:p|reels?))?)\/[\w-]+|stories\/[\w.]+\/\d+)/,
        tracking: /^(?:igsh|igshid|img_index)$/i,
    },
    {
        hosts: {
            "tiktok.com": "tnktok.com",
            "vm.tiktok.com": "vm.tnktok.com",
            "vt.tiktok.com": "vt.tnktok.com",
        },
        path: {
            "tiktok.com": /^\/(?:@[\w.-]+\/(?:video|photo)\/\d+|t\/\w+)/,
            "vm.tiktok.com": /^\/\w+/,
            "vt.tiktok.com": /^\/\w+/,
        },
        tracking: /^(?:_r|_t|_d|is_from_webapp|sender_device|sender_web_id|web_id|share_app_id|share_link_id|u_code|preview_pb|timestamp|checksum|tt_from|enter_from|source|social_share_type|share_item_id|user_id|sec_user_id)$/i,
    },
    {
        hosts: { "reddit.com": "vxreddit.com", "redd.it": "vxreddit.com" },
        path: {
            "reddit.com": /^\/(?:r|u|user)\/[\w-]+\/(?:comments|s)\/\w+/,
            "redd.it": /^\/\w{5,10}(?:$|[/?#])/,
        },
        tracking: /^(?:share_id|rdt|context|ref|ref_source|ref_campaign)$/i,
    },
    {
        hosts: { "bsky.app": "fxbsky.app" },
        path: /^\/profile\/[^/\s]+\/post\/\w+/,
        styles: { gallery: "g.", text: "t.", media: "d." },
    },
    {
        hosts: { "threads.net": "fixthreads.seria.moe", "threads.com": "fixthreads.seria.moe" },
        path: /^\/@[\w.]+\/post\/[\w-]+/,
        tracking: /^(?:xmt|slof)$/i,
    },
    {
        hosts: { "tumblr.com": "tpmblr.com" },
        subdomains: "tumblr.com",
        path: /^\/(?:[\w-]+\/\d+|post\/\d+)/,
        tracking: /^(?:source|ref)$/i,
    },
    {
        hosts: { "facebook.com": "facebed.com" },
        path: /^\/(?:reel\/\d+|watch\/?\?|share\/[rvp]\/\w+|[\w.]+\/(?:videos|posts)\/[\w.-]+|story\.php|permalink\.php|groups\/[\w.]+\/(?:posts|permalink)\/\w+)/,
        tracking: /^(?:mibextid|rdid|sfnsn|extid|ref|__tn__)$/i,
    },
    {
        hosts: { "twitch.tv": "fxtwitch.seria.moe", "clips.twitch.tv": "fxtwitch.seria.moe/clip" },
        path: {
            "twitch.tv": /^\/(?:[\w-]+\/)?clip\/[\w-]+/,
            "clips.twitch.tv": /^\/(?!embed\b)[\w-]{3,}/,
        },
        tracking: /^(?:tt_\w+|filter|range|sort)$/i,
    },
    {
        hosts: { "bilibili.com": "vxbilibili.com", "b23.tv": "vxb23.tv" },
        path: { "bilibili.com": /^\/video\/\w+/, "b23.tv": /^\/\w+/ },
        tracking: /^(?:spm_id_from|vd_source|share_source|share_medium|share_plat|share_session_id|share_tag|timestamp|unique_k|up_id|bbid|ts)$/i,
    },
    {
        hosts: { "pixiv.net": "phixiv.net" },
        path: /^\/(?:(?:[a-z]{2}(?:_[a-z]{2})?\/)?artworks\/\d+|member_illust\.php\?(?:[^#]*&)?illust_id=\d+)/,
        styles: { gallery: "c." },
    },
    {
        hosts: { "deviantart.com": "fixdeviantart.com" },
        path: /^\/[\w-]+\/art\/[\w-]+-\d+/,
        tracking: /^(?:ga_\w+|_gl)$/i,
    },
    { hosts: { "furaffinity.net": "xfuraffinity.net" }, path: /^\/(?:view|full)\/\d+/ },
    { hosts: { "imgur.com": "imgurez.com" }, path: /^\/(?:(?:gallery|a)\/[\w-]+|[A-Za-z0-9]{7}(?=$|[?#]))/ },
    { hosts: { "newgrounds.com": "newgroundsez.com" }, path: /^\/(?:art\/view\/[\w-]+\/[\w-]+|portal\/view\/\d+)/ },
];

const URL_REGEX = /https?:\/\/[^\s<>()]+/gi;
const SKIP_SPAN = /```[\s\S]*?```|`[^`\n]+`|<https?:\/\/[^>]+>|\|\|[\s\S]*?\|\|/g;

function parseUrl(raw) {
    const match = /^(https?):\/\/([^/?#]+)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(raw);
    if (!match) return null;
    return {
        scheme: match[1].toLowerCase(),
        host: match[2].toLowerCase(),
        path: match[3] || "/",
        query: match[4] ? match[4].slice(1) : "",
        hash: match[5] || "",
    };
}

function stripQuery(query, rule) {
    if (!query || !settings.stripTracking) return query;
    return query
        .split("&")
        .filter(pair => {
            const name = pair.split("=")[0];
            return !COMMON_TRACKING.test(name) && !(rule.tracking && rule.tracking.test(name));
        })
        .join("&");
}

function xMirrorTarget(rule, host) {
    if (settings.xMirror === "fixembed") return null;
    if (settings.xMirror === "vxtwitter") return rule.vxHosts[host] || null;
    return rule.hosts[host] || null;
}

function findRule(rawHost) {
    const host = rawHost.startsWith("www.") ? rawHost.slice(4) : rawHost;
    for (const rule of RULES) {
        if (rule.hosts[host]) return { rule, key: host };
        if (rule.subdomains && host.endsWith("." + rule.subdomains)) {
            return { rule, key: rule.subdomains, sub: host.slice(0, -rule.subdomains.length) };
        }
    }
    return null;
}

function rewriteUrl(raw) {
    let suffix = "";
    let candidate = raw;
    while (/[.,!?;:'")\]}]+$/.test(candidate)) {
        suffix = candidate.slice(-1) + suffix;
        candidate = candidate.slice(0, -1);
    }

    const parsed = parseUrl(candidate);
    if (!parsed) return raw;

    const found = findRule(parsed.host);
    if (!found) return raw;

    const { rule, key, sub } = found;
    const pattern = rule.path instanceof RegExp ? rule.path : rule.path[key];
    if (!pattern || !pattern.test(parsed.path + (parsed.query ? "?" + parsed.query : ""))) return raw;

    const query = stripQuery(parsed.query, rule);

    if (rule.vxHosts && settings.xMirror === "fixembed") {
        const inner = encodeURIComponent(`https://${parsed.host}${parsed.path}${query ? "?" + query : ""}`);
        return `https://fixembed.app/embed?url=${inner}${suffix}`;
    }

    let target = rule.vxHosts ? xMirrorTarget(rule, key) : rule.hosts[key];
    if (!target) return raw;

    if (sub && target.indexOf("/") === -1) target = sub + target;

    if (rule.styles) {
        const style = settings.viewStyle;
        if (style !== "default" && rule.styles[style] && target.indexOf("/") === -1) {
            target = rule.styles[style] + target;
        }
    }

    const prefixAt = target.indexOf("/");
    const prefix = prefixAt === -1 ? "" : target.slice(prefixAt);
    const host = prefixAt === -1 ? target : target.slice(0, prefixAt);

    return `https://${host}${prefix}${parsed.path}${query ? "?" + query : ""}${parsed.hash}${suffix}`;
}

function rewriteText(text) {
    return text.replace(URL_REGEX, url => rewriteUrl(url));
}

function rewriteMessage(content) {
    if (!content || content.indexOf("://") === -1) return content;

    let result = "";
    let last = 0;
    for (const match of content.matchAll(SKIP_SPAN)) {
        const at = match.index;
        if (at > last) result += rewriteText(content.slice(last, at));
        result += match[0];
        last = at + match[0].length;
    }
    if (last < content.length) result += rewriteText(content.slice(last));
    return result;
}

phoenix.messages.onSend(text => rewriteMessage(text));

/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export interface EmbedMirror {
    id: string;
    label: string;
    hosts?: Record<string, string>;
    template?: string;
    styles?: Partial<Record<"gallery" | "text" | "media", string>>;
    langFormat?: "path_suffix" | "path_prefix";
    langPathPattern?: RegExp;
}

export interface SiteRule {
    id: string;
    name: string;
    enabledByDefault: boolean;
    hosts: string[];
    pathPattern: RegExp | Record<string, RegExp>;
    allowSubdomains?: boolean;
    trackingParams?: RegExp;
    mirrors: EmbedMirror[];
}

const FIXEMBED_MIRROR: EmbedMirror = {
    id: "fixembed",
    label: "FixEmbed",
    template: "https://fixembed.app/embed?url={url}"
};

function makeXMirrorMap(xHost: string, twitterHost: string): Record<string, string> {
    const hosts: Record<string, string> = { "twitter.com": twitterHost };
    for (const h of [
        "x.com",
        "nitter.net",
        "xcancel.com",
        "nitter.poast.org",
        "nitter.privacyredirect.com",
        "nitter.space",
        "nitter.tiekoetter.com",
        "lightbrd.com"
    ]) {
        hosts[h] = xHost;
    }
    return hosts;
}

const X_LANG_PATH = /^\/(?:[A-Za-z0-9_]{1,15}|i(?:\/web)?)\/status(?:es)?\/\d+(?:\/(?:photo|video)\/\d)?\/?$/;
const PIXIV_LANG_PATH = /^\/(?:[a-z]{2}(?:_[a-z]{2})?\/)?artworks\/\d+/;

export const COMMON_TRACKING_PARAMS = /^(?:utm_\w+|si|fbclid|gclid|mc_cid|mc_eid)$/;

export const SITE_RULES: SiteRule[] = [
    {
        id: "x",
        name: "X (Twitter)",
        enabledByDefault: true,
        hosts: [
            "x.com",
            "twitter.com",
            "nitter.net",
            "xcancel.com",
            "nitter.poast.org",
            "nitter.privacyredirect.com",
            "nitter.space",
            "nitter.tiekoetter.com",
            "lightbrd.com"
        ],
        pathPattern: /^\/(?:[A-Za-z0-9_]{1,15}|i(?:\/web)?)\/status(?:es)?\/\d+/,
        trackingParams: /^(?:s|t|a|ref_src|ref_url)$/,
        mirrors: [
            {
                id: "fxtwitter",
                label: "FxTwitter (fixupx.com)",
                hosts: makeXMirrorMap("fixupx.com", "fxtwitter.com"),
                styles: { gallery: "g.", text: "t.", media: "d." },
                langFormat: "path_suffix",
                langPathPattern: X_LANG_PATH
            },
            {
                id: "vxtwitter",
                label: "vxTwitter (fixvx.com)",
                hosts: makeXMirrorMap("fixvx.com", "vxtwitter.com"),
                styles: { media: "d." },
                langFormat: "path_suffix",
                langPathPattern: X_LANG_PATH
            },
            FIXEMBED_MIRROR
        ]
    },
    {
        id: "instagram",
        name: "Instagram",
        enabledByDefault: true,
        hosts: ["instagram.com"],
        pathPattern: /^\/(?:(?:[\w.]+\/)?(?:p|reels?|tv|share(?:\/(?:p|reels?))?)\/[\w-]+|stories\/[\w.]+\/\d+)/,
        trackingParams: /^(?:igsh|igshid|img_index)$/,
        mirrors: [
            { id: "kkinstagram", label: "KKInstagram", hosts: { "instagram.com": "kkinstagram.com" } },
            { id: "instafix", label: "InstaFix", hosts: { "instagram.com": "eeinstagram.com" } },
            { id: "oginstagram", label: "OGInstagram", hosts: { "instagram.com": "oginstagram.com" } },
            { id: "vxinstagram", label: "vxInstagram", hosts: { "instagram.com": "vxinstagram.com" } },
            FIXEMBED_MIRROR
        ]
    },
    {
        id: "tiktok",
        name: "TikTok",
        enabledByDefault: true,
        hosts: ["tiktok.com", "vm.tiktok.com", "vt.tiktok.com"],
        pathPattern: {
            "tiktok.com": /^\/(?:@[\w.-]+\/(?:video|photo)\/\d+|t\/\w+)/,
            "vm.tiktok.com": /^\/\w+/,
            "vt.tiktok.com": /^\/\w+/
        },
        trackingParams: /^(?:_r|_t|_d|is_from_webapp|sender_device|sender_web_id|web_id|share_app_id|share_link_id|u_code|preview_pb|timestamp|checksum|tt_from|enter_from|source|social_share_type|share_item_id|user_id|sec_user_id)$/,
        mirrors: [
            {
                id: "fxtiktok",
                label: "fxTikTok (tnktok.com)",
                hosts: { "tiktok.com": "tnktok.com", "vm.tiktok.com": "vm.tnktok.com", "vt.tiktok.com": "vt.tnktok.com" },
                styles: { media: "d." }
            },
            {
                id: "tiktxk",
                label: "tiktxk",
                hosts: { "tiktok.com": "tiktxk.com", "vm.tiktok.com": "vm.tiktxk.com", "vt.tiktok.com": "vt.tiktxk.com" }
            },
            FIXEMBED_MIRROR
        ]
    },
    {
        id: "reddit",
        name: "Reddit",
        enabledByDefault: true,
        hosts: ["reddit.com", "redd.it"],
        pathPattern: {
            "reddit.com": /^\/(?:r|u|user)\/[\w-]+\/(?:comments|s)\/\w+/,
            "redd.it": /^\/\w{5,10}(?:$|[/?#])/
        },
        trackingParams: /^(?:share_id|rdt|context|ref|ref_source|ref_campaign)$/,
        mirrors: [
            { id: "vxreddit", label: "vxReddit", hosts: { "reddit.com": "vxreddit.com", "redd.it": "vxreddit.com" } },
            { id: "rxddit", label: "rxddit", hosts: { "reddit.com": "rxddit.com", "redd.it": "rxddit.com" } },
            { id: "fixreddit", label: "FixReddit", hosts: { "reddit.com": "fxreddit.seria.moe", "redd.it": "fxreddit.seria.moe" } },
            FIXEMBED_MIRROR
        ]
    },
    {
        id: "bluesky",
        name: "Bluesky",
        enabledByDefault: true,
        hosts: ["bsky.app"],
        pathPattern: /^\/profile\/[^/\s]+\/post\/\w+/,
        mirrors: [
            {
                id: "fxbsky",
                label: "FxBluesky",
                hosts: { "bsky.app": "fxbsky.app" },
                styles: { gallery: "g.", text: "t.", media: "d." },
                langFormat: "path_suffix",
                langPathPattern: /^\/profile\/[^/\s?#]+\/post\/\w+(?:\/photo\/\d+)?\/?$/
            },
            { id: "vixbluesky", label: "VixBluesky", hosts: { "bsky.app": "bskx.app" }, styles: { media: "r." } },
            { id: "fixbluesky", label: "FixBluesky", hosts: { "bsky.app": "bsyy.app" } },
            { id: "bskye", label: "bskye", hosts: { "bsky.app": "bskye.app" } }
        ]
    },
    {
        id: "threads",
        name: "Threads",
        enabledByDefault: true,
        hosts: ["threads.net", "threads.com"],
        pathPattern: /^\/@[\w.]+\/post\/[\w-]+/,
        trackingParams: /^(?:xmt|slof)$/,
        mirrors: [
            FIXEMBED_MIRROR,
            { id: "fixthreads", label: "FixThreads", hosts: { "threads.net": "fixthreads.seria.moe", "threads.com": "fixthreads.seria.moe" } }
        ]
    },
    {
        id: "tumblr",
        name: "Tumblr",
        enabledByDefault: true,
        hosts: ["tumblr.com"],
        allowSubdomains: true,
        pathPattern: {
            "tumblr.com": /^\/[\w-]+\/\d+/,
            "*.tumblr.com": /^\/post\/\d+/
        },
        trackingParams: /^(?:source|ref)$/,
        mirrors: [
            { id: "fxtumblr", label: "fxtumblr", hosts: { "tumblr.com": "tpmblr.com", "*.tumblr.com": "*.tpmblr.com" } },
            FIXEMBED_MIRROR
        ]
    },
    {
        id: "facebook",
        name: "Facebook",
        enabledByDefault: true,
        hosts: ["facebook.com"],
        pathPattern: /^\/(?:reel\/\d+|watch\/?\?|share\/[rvp]\/\w+|[\w.]+\/(?:videos|posts)\/[\w.-]+|story\.php|permalink\.php|groups\/[\w.]+\/(?:posts|permalink)\/\w+)/,
        trackingParams: /^(?:mibextid|rdid|sfnsn|extid|ref|__tn__)$/,
        mirrors: [{ id: "facebed", label: "facebed", hosts: { "facebook.com": "facebed.com" } }]
    },
    {
        id: "twitch",
        name: "Twitch Clips",
        enabledByDefault: true,
        hosts: ["twitch.tv", "clips.twitch.tv"],
        pathPattern: {
            "twitch.tv": /^\/(?:[\w-]+\/)?clip\/[\w-]+/,
            "clips.twitch.tv": /^\/(?!embed\b)[\w-]{3,}/
        },
        trackingParams: /^(?:tt_\w+|filter|range|sort)$/,
        mirrors: [
            { id: "fxtwitch", label: "fxtwitch", hosts: { "twitch.tv": "fxtwitch.seria.moe", "clips.twitch.tv": "fxtwitch.seria.moe/clip" } },
            FIXEMBED_MIRROR
        ]
    },
    {
        id: "bilibili",
        name: "Bilibili",
        enabledByDefault: true,
        hosts: ["bilibili.com", "b23.tv"],
        pathPattern: {
            "bilibili.com": /^\/video\/\w+/,
            "b23.tv": /^\/\w+/
        },
        trackingParams: /^(?:spm_id_from|vd_source|share_source|share_medium|share_plat|share_session_id|share_tag|timestamp|unique_k|up_id|bbid|ts)$/,
        mirrors: [
            { id: "bilifix", label: "BiliFix", hosts: { "bilibili.com": "vxbilibili.com", "b23.tv": "vxb23.tv" } },
            { id: "fxbilibili", label: "fxbilibili", hosts: { "bilibili.com": "fxbilibili.seria.moe", "b23.tv": "fxbilibili.seria.moe/b23" } },
            FIXEMBED_MIRROR
        ]
    },
    {
        id: "pixiv",
        name: "Pixiv",
        enabledByDefault: true,
        hosts: ["pixiv.net"],
        pathPattern: /^\/(?:(?:[a-z]{2}(?:_[a-z]{2})?\/)?artworks\/\d+|member_illust\.php\?(?:[^#]*&)?illust_id=\d+)/,
        mirrors: [
            { id: "phixiv", label: "phixiv", hosts: { "pixiv.net": "phixiv.net" }, styles: { gallery: "c." }, langFormat: "path_prefix", langPathPattern: PIXIV_LANG_PATH },
            { id: "ppxiv", label: "ppxiv", hosts: { "pixiv.net": "ppxiv.net" }, styles: { gallery: "c." }, langFormat: "path_prefix", langPathPattern: PIXIV_LANG_PATH },
            FIXEMBED_MIRROR
        ]
    },
    {
        id: "deviantart",
        name: "DeviantArt",
        enabledByDefault: true,
        hosts: ["deviantart.com"],
        pathPattern: /^\/[\w-]+\/art\/[\w-]+-\d+/,
        trackingParams: /^(?:ga_\w+|_gl)$/,
        mirrors: [
            { id: "fixdeviantart", label: "fixDeviantArt", hosts: { "deviantart.com": "fixdeviantart.com" } },
            FIXEMBED_MIRROR
        ]
    },
    {
        id: "furaffinity",
        name: "Fur Affinity",
        enabledByDefault: true,
        hosts: ["furaffinity.net"],
        pathPattern: /^\/(?:view|full)\/\d+/,
        mirrors: [{ id: "xfuraffinity", label: "xfuraffinity", hosts: { "furaffinity.net": "xfuraffinity.net" } }]
    },
    {
        id: "imgur",
        name: "Imgur",
        enabledByDefault: true,
        hosts: ["imgur.com"],
        pathPattern: /^\/(?:(?:gallery|a)\/[\w-]+|[A-Za-z0-9]{7}(?=$|[?#]))/,
        mirrors: [{ id: "embedez", label: "EmbedEZ", hosts: { "imgur.com": "imgurez.com" } }]
    },
    {
        id: "newgrounds",
        name: "Newgrounds",
        enabledByDefault: true,
        hosts: ["newgrounds.com"],
        pathPattern: /^\/(?:art\/view\/[\w-]+\/[\w-]+|portal\/view\/\d+)/,
        mirrors: [{ id: "embedez", label: "EmbedEZ", hosts: { "newgrounds.com": "newgroundsez.com" } }]
    },
    {
        id: "youtube",
        name: "YouTube",
        enabledByDefault: false,
        hosts: ["youtube.com", "youtu.be", "music.youtube.com"],
        pathPattern: {
            "youtube.com": /^\/(?:watch\?(?:[^#]*&)?v=[\w-]{11}|shorts\/[\w-]{11}|live\/[\w-]{11})/,
            "youtu.be": /^\/[\w-]{11}/,
            "music.youtube.com": /^\/watch\?(?:[^#]*&)?v=[\w-]{11}/
        },
        trackingParams: /^(?:feature|pp|ab_channel|embeds_\w+)$/,
        mirrors: [
            { id: "koutube", label: "Koutube", hosts: { "youtube.com": "koutube.com", "youtu.be": "koutu.be", "music.youtube.com": "music.koutube.com" } },
            FIXEMBED_MIRROR
        ]
    },
    {
        id: "spotify",
        name: "Spotify",
        enabledByDefault: false,
        hosts: ["open.spotify.com"],
        pathPattern: /^\/(?:intl-[\w-]+\/)?track\/\w+/,
        trackingParams: /^(?:context|nd|go|dl_branch)$/,
        mirrors: [{ id: "fxspotify", label: "FxSpotify", hosts: { "open.spotify.com": "fxspotify.com" } }]
    },
    {
        id: "pinterest",
        name: "Pinterest",
        enabledByDefault: false,
        hosts: ["pinterest.com"],
        pathPattern: /^\/pin\/\d+/,
        trackingParams: /^(?:invite_code|sender|sfo|mweb_unauth_id)$/,
        mirrors: [
            FIXEMBED_MIRROR,
            { id: "embedez", label: "EmbedEZ", hosts: { "pinterest.com": "pinterestez.com" } }
        ]
    }
];

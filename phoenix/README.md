# Lencord plugins for Phoenix (Sunbird)

Discord's Phoenix client is a compiled Rust/GPUI program. Lencord cannot load there.
These are ports of Lencord plugins to the [Sunbird](https://sunbird.tools/) plugin
runtime, which runs sandboxed TypeScript/JavaScript inside Phoenix.

Each file is a ready bundle. There is no build step.

## Install

1. Install Sunbird from <https://sunbird.tools/> and open Phoenix.
2. Open **Settings → Sunbird**.
3. Install a plugin from a file (`plugins/*.js`), or from a raw URL.
4. Turn the plugin on. A plugin asks for its permissions on first load.

## Plugins

| File | Lencord plugin | Permissions | What it does |
| --- | --- | --- | --- |
| `lencord-linkfix.js` | FixLinkPreviews | `messages` | Rewrites X, Instagram, TikTok, Reddit, Bluesky, Threads, Tumblr, Facebook, Twitch, Bilibili, Pixiv, DeviantArt, Fur Affinity, Imgur and Newgrounds links to embed mirrors. Strips tracking parameters. Skips code blocks, inline code, spoilers and `<...>` links. |
| `lencord-silent-typing.js` | SilentTyping | `discord` | Drops `POST /channels/{id}/typing`, with an allow list of channels. |
| `lencord-copy-bio.js` | CopyProfileBios | `discord` | Adds **Copy Bio** and **Copy Pronouns** rows to user menus. Desktop Phoenix only, because it needs `addMenuAction`. |
| `lencord-hypesquad.js` | HypeSquad | `discord` | `/hypesquad` joins Bravery, Brilliance, Balance or leaves. |

## Check

```bash
node --check phoenix/plugins/*.js
node phoenix/check.mjs
```

`check.mjs` runs the link rewriter with a fake `phoenix` object and asserts the
expected URLs. It does not load Sunbird or Phoenix.

## Limits

- These files are not part of the Lencord build. The Vencord fork still targets
  Electron only.
- Not ported: plugins that need Electron UI, CSS, React or Discord webpack modules.
  That covers most of Lencord: themes, settings tabs, the titlebar toggle, and
  plugins such as MessageHighlights, ExpandMessageBar, CleanChannelNames and
  SplitLargeMessages.
- The code is untested on a real Phoenix build. The API is from Sunbird's
  `crates/runtime/phoenix.d.ts` (November 2026, Sunbird alpha).
- A Sunbird alpha update can change or remove API methods. The plugins check for
  missing methods where it matters.

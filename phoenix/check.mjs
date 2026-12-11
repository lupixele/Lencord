#!/usr/bin/env node
// Runs the link rewriter from lencord-linkfix.js with a fake `phoenix` object.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const file = path.join(import.meta.dirname, "plugins", "lencord-linkfix.js");
const source = fs.readFileSync(file, "utf8");

let onSend;
const phoenix = {
    settings: {
        define: schema => Object.fromEntries(Object.entries(schema).map(([key, spec]) => [key, spec.default])),
    },
    messages: { onSend: fn => (onSend = fn) },
    log: console,
};

new Function("phoenix", source)(phoenix);
assert.equal(typeof onSend, "function", "plugin must register a send interceptor");

const cases = [
    ["https://x.com/user/status/123?s=20&t=abc", "https://fixupx.com/user/status/123"],
    ["https://twitter.com/user/status/123", "https://fxtwitter.com/user/status/123"],
    ["https://www.instagram.com/p/ABC123/?igsh=xyz", "https://kkinstagram.com/p/ABC123/"],
    ["https://www.reddit.com/r/x/comments/abc/?share_id=1", "https://vxreddit.com/r/x/comments/abc/"],
    ["https://bsky.app/profile/a.bsky.social/post/xyz", "https://fxbsky.app/profile/a.bsky.social/post/xyz"],
    ["look https://x.com/a/status/9.", "look https://fixupx.com/a/status/9."],
    ["https://example.com/post/1", "https://example.com/post/1"],
    ["`https://x.com/a/status/1`", "`https://x.com/a/status/1`"],
    ["https://youtu.be/dQw4w9WgXcQ", "https://youtu.be/dQw4w9WgXcQ"],
];

for (const [input, expected] of cases) {
    assert.equal(onSend(input), expected, `unexpected result for ${input}`);
}

console.log(`${cases.length} link cases pass`);

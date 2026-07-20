import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultUrlTransform } from "react-markdown";
import { transformChatMarkdownUrl } from "./chat-markdown-url-transform";

describe("transformChatMarkdownUrl", () => {
  it("passes uxcite citation pseudo-URLs through unchanged", () => {
    assert.equal(transformChatMarkdownUrl("uxcite:3"), "uxcite:3");
    assert.equal(transformChatMarkdownUrl("  uxcite:12  "), "uxcite:12");
  });

  it("delegates other URLs to react-markdown defaultUrlTransform", () => {
    assert.equal(transformChatMarkdownUrl("https://example.com/path"), "https://example.com/path");
    assert.equal(transformChatMarkdownUrl("/relative"), defaultUrlTransform("/relative"));
  });

  it("blocks javascript: URLs like the default sanitizer", () => {
    const out = transformChatMarkdownUrl("javascript:alert(1)");
    assert.equal(out, "");
  });
});

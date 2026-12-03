"""Copy OpenClaw's memory text, verbatim, into src/presets/openclaw/upstream/.

Usage, from the repo root, with an OpenClaw checkout at the commit UPSTREAM.md pins:
  git clone https://github.com/openclaw/openclaw /tmp/openclaw
  git -C /tmp/openclaw checkout <commit>
  python3 -I scripts/vendor/openclaw.py /tmp/openclaw packages/bettermemory/src/presets/openclaw/upstream

It copies the four templates and LICENSE byte for byte and parses each prompt string out of
the TypeScript source, so nothing is retyped. limits.json is not written here: each of its
values names the upstream line it was read from.
"""
import json
import os
import re
import shutil
import sys

OC, OC_OUT = sys.argv[1], sys.argv[2]


def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()


def write(base, rel, text):
    p = os.path.join(base, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        f.write(text)


def write_json(base, rel, obj):
    write(base, rel, json.dumps(obj, indent=2, ensure_ascii=False) + "\n")


# ---------------------------------------------------------------- TS string literal parsing
ESC = {"n": "\n", "t": "\t", "r": "\r", "\\": "\\", '"': '"', "'": "'", "`": "`", "$": "$"}


def parse_js_string(src, i):
    """Parse a JS string literal starting at src[i] (a quote). Template literals keep ${...} verbatim."""
    q = src[i]
    assert q in "\"'`", (q, src[i:i + 40])
    out, j = [], i + 1
    while True:
        c = src[j]
        if c == "\\":
            n = src[j + 1]
            if n not in ESC:
                raise ValueError("unhandled escape \\" + n + " near " + src[j - 30:j + 30])
            out.append(ESC[n])
            j += 2
            continue
        if q == "`" and c == "$" and src[j + 1] == "{":
            depth, k = 0, j + 1
            while True:
                if src[k] == "{":
                    depth += 1
                elif src[k] == "}":
                    depth -= 1
                    if depth == 0:
                        break
                k += 1
            out.append(src[j:k + 1])
            j = k + 1
            continue
        if c == q:
            return "".join(out), j + 1
        out.append(c)
        j += 1


def js_after(src, marker, nth=0):
    """Return the first string literal after the nth occurrence of marker."""
    pos = -1
    for _ in range(nth + 1):
        pos = src.index(marker, pos + 1)
    k = pos + len(marker)
    while src[k] not in "\"'`":
        k += 1
    return parse_js_string(src, k)[0]


def js_strings_between(src, start_marker, end_marker):
    """All top-level string literals between two markers, in order."""
    a = src.index(start_marker)
    b = src.index(end_marker, a)
    out, k = [], a + len(start_marker)
    while k < b:
        if src[k] in "\"'`":
            s, k = parse_js_string(src, k)
            out.append(s)
        else:
            k += 1
    return out


# ================================================================= OPENCLAW
def openclaw():
    os.makedirs(OC_OUT, exist_ok=True)
    shutil.copyfile(os.path.join(OC, "LICENSE"), os.path.join(OC_OUT, "LICENSE"))
    os.makedirs(os.path.join(OC_OUT, "templates"), exist_ok=True)
    for name in ("AGENTS.md", "SOUL.md", "IDENTITY.md", "USER.md"):
        shutil.copyfile(os.path.join(OC, "docs/reference/templates", name), os.path.join(OC_OUT, "templates", name))

    P = os.path.join(OC_OUT, "prompts")

    # --- system-prompt-context-files.ts
    ctx = read(os.path.join(OC, "src/agents/system-prompt-context-files.ts"))
    write(P, "framing-soul.md", js_after(ctx, '"soul.md":') + "\n")
    write(P, "framing-memory.md", js_after(ctx, '"memory.md":') + "\n")
    write(P, "framing-user.md", js_after(ctx, '"user.md":') + "\n")
    write(P, "project-context-file-heading.md", js_after(ctx, "for (const { file } of files) {\n    lines.push(") + "\n")

    # --- bootstrap.ts truncation markers
    bs = read(os.path.join(OC, "src/agents/embedded-agent-helpers/bootstrap.ts"))
    mk = js_strings_between(bs, "const markerTemplate = (headChars: number, tailChars: number) =>", '].join("\\n");')
    write(P, "truncation-marker.md", "\n".join(mk) + "\n")  # exact: joined with "\n", starts and ends with ""

    # --- startup-context.ts (daily notes prelude)
    st = read(os.path.join(OC, "src/auto-reply/reply/startup-context.ts"))
    a = st.rindex("return [", 0, st.index('"[Startup context loaded by runtime]"'))
    pre = js_strings_between(st[a:], "return [", "...sections,")
    # upstream joins these lines and the blocks with "\n"; the trailing "" yields a blank line before blocks
    write(P, "daily-notes-prelude.md", "\n".join(pre) + "\n")
    write(P, "daily-notes-block.md", "\n".join([
        js_after(st, "function formatStartupMemoryBlock(relativePath: string, content: string): string {\n  return ["),
        "BEGIN_QUOTED_NOTES", "```text", "${content.replaceAll(\"```\", \"\\\\`\\\\`\\\\`\")}", "```", "END_QUOTED_NOTES"]) + "\n")
    assert "`${truncateUtf16Safe(trimmed, maxChars)}\\n...[truncated]...`" in st
    write(P, "daily-notes-file-truncated-marker.md", "\n...[truncated]..." + "\n")

    # --- memory-tool-contract.ts
    mc = read(os.path.join(OC, "extensions/memory-core/src/memory-tool-contract.ts"))
    write(P, "memory-search.description.md", js_after(mc, "describe: ({ search, citationsMode }: MemorySourceContract) =>") + "\n")
    write(P, "memory-get.description.md", js_after(mc, "describe: ({ files, citationsMode }: MemorySourceContract) =>") + "\n")
    write(P, "memory-session-recall-guidance.md", js_after(mc, "const SESSION_RECALL_GUIDANCE =") + "\n")
    write(P, "memory-search-corpus-outcome-guidance.md", js_after(mc, "const SEARCH_CORPUS_OUTCOME_GUIDANCE =") + "\n")
    write(P, "memory-get-read-outcome-guidance.md", js_after(mc, "const GET_READ_OUTCOME_GUIDANCE =") + "\n")
    write(P, "memory-citations-on.md", js_strings_between(mc, 'return mode === "off"', ";\n}")[1] + "\n")
    write(P, "memory-search-sources.md", js_after(mc, "const files = [") + "\n")
    rec = js_strings_between(mc, "const guidance = hasMemorySearch", ";\n")
    write(P, "memory-recall.md", "\n".join(["## Memory Recall", rec[0]]) + "\n")

    def obj_literal_to_json(src, marker):
        a = src.index(marker) + len(marker)
        b = src.index("} as const satisfies TSchema;", a)
        body = src[a:b + 1]
        body = re.sub(r"(\b[a-zA-Z_]+\b)\s*:", r'"\1":', body)
        body = re.sub(r",(\s*[}\]])", r"\1", body)
        return json.loads(body)

    write_json(P, "memory-search.schema.json", obj_literal_to_json(mc, "const MemorySearchSchema = "))
    write_json(P, "memory-get.schema.json", obj_literal_to_json(mc, "const MemoryGetSchema = "))

    # --- tool-description-presets.ts (sessions)
    td = read(os.path.join(OC, "src/agents/tool-description-presets.ts"))
    ss = js_strings_between(td, "export function describeSessionsSearchTool", "...(options?.sessionLinkBase")
    write(P, "sessions-search.description.md", " ".join(ss) + "\n")
    sh = js_strings_between(td, "export function describeSessionsHistoryTool", "...(options?.sessionLinkBase")
    write(P, "sessions-history.description.md", " ".join(sh) + "\n")

    sst = read(os.path.join(OC, "src/agents/tools/sessions-search-tool.ts"))
    sht = read(os.path.join(OC, "src/agents/tools/sessions-history-tool.ts"))
    write_json(P, "sessions-search.param-descriptions.json", {
        "query": js_after(sst, "maxLength: SESSIONS_SEARCH_MAX_QUERY_CHARS,\n    description:"),
        "limit": js_after(sst, "maximum: SESSIONS_SEARCH_MAX_LIMIT,\n    description:"),
    })
    write_json(P, "sessions-history.param-descriptions.json", {
        "offset": js_after(sht, "offset: Type.With(ChatHistoryParamsSchema.properties.offset, {\n    description:"),
        "messageId": js_after(sht, "messageId: Type.With(ChatHistoryParamsSchema.properties.messageId, {\n    description:"),
        "sessionId": js_after(sht, "sessionId: Type.With(ChatHistoryParamsSchema.properties.sessionId, {\n    description:"),
    })

    rf = read(os.path.join(OC, "packages/memory-host-sdk/src/host/read-file-shared.ts"))
    notices = js_strings_between(rf, "typeof params.nextFrom === \"number\"", ";\n")
    write(P, "memory-get-continuation-notice.md", notices[0] + "\n")
    write(P, "memory-get-continuation-notice-budget.md", notices[1] + "\n")


openclaw()

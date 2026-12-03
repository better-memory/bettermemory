"""Vendor Hermes Agent's memory text into packages/bettermemory/src/presets/hermes/upstream/prompts.

Fetches the pinned commit's source files and extracts each string with Python's ast, so nothing
is retyped. A bump changes COMMIT, reruns this, and reviews the diff.

Needs Python 3.12+ (older ast reports wrong positions inside f-strings).
Usage: python3 -I scripts/vendor/hermes.py [<local hermes-agent checkout at COMMIT>]
"""
import ast
import json
import os
import shutil
import sys
import urllib.request

assert sys.version_info >= (3, 12), "Python 3.12+ is needed: older ast reports wrong positions inside f-strings."

COMMIT = "eab11c6728408f6cc62c1db921f1718793eb9b8f"
RAW = f"https://raw.githubusercontent.com/NousResearch/hermes-agent/{COMMIT}/"
SOURCES = [
    "LICENSE",
    "tools/memory_tool.py",
    "tools/memory_tool_store.py",
    "tools/session_search_tool.py",
    "agent/prompt_builder.py",
]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../packages/bettermemory/src/presets/hermes/upstream")
PROMPTS = os.path.join(OUT, "prompts")
LOCAL = sys.argv[1] if len(sys.argv) > 1 else None


def source(rel):
    if LOCAL is not None:
        with open(os.path.join(LOCAL, rel), encoding="utf-8") as f:
            return f.read()
    with urllib.request.urlopen(RAW + rel) as response:
        return response.read().decode("utf-8")


def write(rel, text):
    path = os.path.join(PROMPTS, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def write_text(rel, text):
    write(rel, text + "\n")


def write_json(rel, obj):
    write(rel, json.dumps(obj, indent=2, ensure_ascii=False) + "\n")


def module(rel):
    src = source(rel)
    return src, ast.parse(src)


def assigned(tree, name):
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == name for t in node.targets):
            return node.value
        if isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name) and node.target.id == name:
            return node.value
    raise KeyError(name)


def function(tree, name):
    for node in ast.walk(tree):
        if isinstance(node, ast.FunctionDef) and node.name == name:
            return node
    raise KeyError(name)


def template(src, node):
    """A string or f-string as template text: literal parts verbatim, {expr[:spec]} for fields."""
    if isinstance(node, ast.Constant):
        return node.value
    assert isinstance(node, ast.JoinedStr), ast.dump(node)[:200]
    parts = []
    for value in node.values:
        if isinstance(value, ast.Constant):
            parts.append(value.value)
            continue
        expr = ast.get_source_segment(src, value.value)
        spec = ""
        if value.format_spec is not None:
            spec = ":" + "".join(
                x.value if isinstance(x, ast.Constant) else "{" + ast.get_source_segment(src, x.value) + "}"
                for x in value.format_spec.values)
        conversion = "" if value.conversion == -1 else "!" + chr(value.conversion)
        parts.append("{" + expr + conversion + spec + "}")
    return "".join(parts)


def strings_in(src, node):
    nested = {id(part) for n in ast.walk(node) if isinstance(n, ast.JoinedStr) for part in ast.walk(n) if part is not n}
    return [template(src, n) for n in ast.walk(node) if id(n) not in nested and
            (isinstance(n, ast.JoinedStr) or (isinstance(n, ast.Constant) and isinstance(n.value, str)))]


def one(candidates, prefix):
    found = [c for c in candidates if c.startswith(prefix)]
    assert len(set(found)) == 1, (prefix, found)
    return found[0]


os.makedirs(OUT, exist_ok=True)
if os.path.isdir(PROMPTS):
    shutil.rmtree(PROMPTS)
with open(os.path.join(OUT, "LICENSE"), "w", encoding="utf-8") as f:
    f.write(source("LICENSE"))

mt_src, mt = module("tools/memory_tool.py")
write_json("memory.schema.json", ast.literal_eval(assigned(mt, "MEMORY_SCHEMA")))
write_text("memory-error-replace-removed.md", ast.literal_eval(assigned(mt, "_REPLACE_REMOVED")))

ms_src, ms = module("tools/memory_tool_store.py")
write_json("memory-block-headers.json", ast.literal_eval(assigned(ms, "MEMORY_BLOCK_HEADERS")))
returned = [n for n in ast.walk(function(ms, "_render_block")) if isinstance(n, ast.Return) and isinstance(n.value, ast.JoinedStr)]
write_text("memory-block.template.md", template(ms_src, returned[0].value))
returned = [n for n in ast.walk(function(ms, "_usage_pct")) if isinstance(n, ast.Return)]
write_text("memory-usage.template.md", template(ms_src, returned[0].value))
write_text("memory-error-retry-cap.md", one(strings_in(ms_src, function(ms, "_consolidation_failure")), "Memory consolidation"))
write_text("memory-error-full.md", one(strings_in(ms_src, function(ms, "_add_overflow")), "Memory at "))
write_text("memory-success-note.md", one(strings_in(ms_src, function(ms, "_success_response")), "Write saved"))
write_text("memory-error-batch-suffix.md", [s for s in strings_in(ms_src, function(ms, "_batch_failure")) if "all-or-nothing" in s][0])
batch = strings_in(ms_src, function(ms, "_batch"))
write_text("memory-error-refuse-empty.md", one(batch, "Refusing to empty"))
write_text("memory-error-batch-over-budget.md", one(batch, "Applying all"))
write_json("memory-success-messages.json", {"batch": one(batch, "Applied ")})

operation = strings_in(ms_src, function(ms, "_apply_batch_op"))
no_match = strings_in(ms_src, function(ms, "_no_match_error"))
patch_entry = strings_in(ms_src, function(ms, "_patch_entry"))
write_json("memory-batch-errors.json", {
    "addContentRequired": one(operation, "{pos}: content is required."),
    "oldTextRequired": one(operation, "{pos}: old_text is required."),
    "patchContentRequired": one(operation, "{pos}: content is required — set this operation object's own 'content' to the new"),
    "patchDropHint": ast.literal_eval(assigned(ms, "PATCH_DROP_HINT")),
    "ambiguous": one(operation, "{pos}: '{old_text}' matched multiple"),
    "noMatch": one(no_match, "No entry matched"),
    "noMatchSpansEntries": one(no_match, " old_text must come from ONE entry"),
    "noMatchClosest": one(no_match, " (closest_entries below)."),
    "noMatchEnd": ".",
    "repeatedSpan": one(strings_in(ms_src, function(ms, "_repeated_span_message")), "'{old_text}' appears"),
    "patchNoOp": one(patch_entry, "Patch is a no-op"),
    "overLimit": one(strings_in(ms_src, function(ms, "_over_limit")), "would put memory at"),
})
assert '"."' in ast.get_source_segment(ms_src, function(ms, "_no_match_error"))

pb_src, pb = module("agent/prompt_builder.py")
guidance = sorted((n.lineno, n.value) for n in ast.walk(function(pb, "build_memory_guidance"))
                  if isinstance(n, ast.Constant) and isinstance(n.value, str) and len(n.value) > 40
                  and not n.value.startswith("Adapt store"))
frame_memory, _frame_profile, _skills_available, skills_unavailable, tail = [v for _, v in guidance]
write_text("memory-guidance.parts/frame-memory-enabled.md", frame_memory)
write_text("memory-guidance.parts/skills-unavailable.md", skills_unavailable)
write_text("memory-guidance.parts/tail.md", tail)
write_text("session-search-guidance.md", ast.literal_eval(assigned(pb, "SESSION_SEARCH_GUIDANCE")))
write_text("default-identity.md", ast.literal_eval(assigned(pb, "DEFAULT_AGENT_IDENTITY")))

ss_src, ss = module("tools/session_search_tool.py")
write_json("session-search.schema.json", ast.literal_eval(assigned(ss, "SESSION_SEARCH_SCHEMA")))
read_session = function(ss, "_read_session")
write_text("session-search-read-truncated.template.md", one(strings_in(ss_src, read_session), "Session has "))
print("vendored", COMMIT)

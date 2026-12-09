import hashlib
import json
import math
from pathlib import Path
import re
from typing import Any, Callable

from app.gemini import embed as default_embed
from schemas.models import ExtractedDocument, Rule, Source

REPO_ROOT = Path(__file__).resolve().parents[2]
RULES_DIR = REPO_ROOT / "data" / "rules"
# Every service's rules: one JSON file per service in data/rules. A department adds a service by adding a file.
DEFAULT_RULES_PATH = RULES_DIR
DEFAULT_SOURCES_PATH = REPO_ROOT / "data" / "sources" / "sources.json"
DEFAULT_EMBEDDINGS_CACHE = REPO_ROOT / "data" / "rules" / ".embeddings.json"

_TOKEN_RE = re.compile(
    r"""
    \s*(?:
        (?P<op>==|!=|<=|>=|<|>)|
        (?P<lparen>\()|
        (?P<rparen>\))|
        (?P<string>'[^']*'|"[^"]*")|
        (?P<number>-?\d+(?:\.\d+)?)|
        (?P<ident>[A-Za-z_][A-Za-z0-9_]*)
    )
    """,
    re.VERBOSE,
)


class ConditionSyntaxError(ValueError):
    """Raised when a rule condition cannot be safely parsed."""


def _tokenize_condition(expr: str) -> list[tuple[str, str]]:
    tokens: list[tuple[str, str]] = []
    pos = 0
    while pos < len(expr):
        if expr[pos].isspace():
            pos += 1
            continue
        match = _TOKEN_RE.match(expr, pos)
        if not match:
            raise ConditionSyntaxError(f"Unexpected token in condition at position {pos}: {expr!r}")
        kind = match.lastgroup
        assert kind is not None
        tokens.append((kind, match.group(kind)))
        pos = match.end()
    return tokens


class _SafeConditionParser:
    """Tiny recursive-descent evaluator for rule conditions with zero eval()."""

    def __init__(self, tokens: list[tuple[str, str]], answers: dict[str, Any]) -> None:
        self.tokens = tokens
        self.answers = answers
        self.pos = 0

    def _peek(self) -> tuple[str, str] | None:
        return self.tokens[self.pos] if self.pos < len(self.tokens) else None

    def _consume(self) -> tuple[str, str]:
        tok = self.tokens[self.pos]
        self.pos += 1
        return tok

    def parse(self) -> bool:
        result = self._parse_or()
        if self._peek() is not None:
            raise ConditionSyntaxError(f"Unexpected trailing token: {self._peek()}")
        return bool(result)

    def _parse_or(self) -> bool:
        left = self._parse_and()
        while (tok := self._peek()) is not None and tok == ("ident", "or"):
            self._consume()
            right = self._parse_and()
            left = left or right
        return left

    def _parse_and(self) -> bool:
        left = self._parse_not()
        while (tok := self._peek()) is not None and tok == ("ident", "and"):
            self._consume()
            right = self._parse_not()
            left = left and right
        return left

    def _parse_not(self) -> bool:
        tok = self._peek()
        if tok == ("ident", "not"):
            self._consume()
            return not self._parse_not()
        return self._parse_comparison()

    def _parse_comparison(self) -> bool:
        tok = self._peek()
        if tok is not None and tok[0] == "lparen":
            self._consume()
            val = self._parse_or()
            closing = self._peek()
            if closing is None or closing[0] != "rparen":
                raise ConditionSyntaxError("Missing closing parenthesis in condition")
            self._consume()
            return val

        left = self._parse_atom()
        op_tok = self._peek()
        if op_tok is not None and op_tok[0] == "op":
            _, op = self._consume()
            right = self._parse_atom()
            return _apply_operator(op, left, right)
        return bool(left)

    def _parse_atom(self) -> Any:
        tok = self._peek()
        if tok is None:
            raise ConditionSyntaxError("Unexpected end of condition")
        kind, value = self._consume()
        if kind == "string":
            return value[1:-1]
        if kind == "number":
            return float(value) if "." in value else int(value)
        if kind == "ident":
            lowered = value.lower()
            if lowered == "true" or lowered == "always":
                return True
            if lowered == "false" or lowered == "never":
                return False
            if lowered == "none" or lowered == "null":
                return None
            return self.answers.get(value)
        raise ConditionSyntaxError(f"Unexpected token in atom: {(kind, value)}")


def _apply_operator(op: str, left: Any, right: Any) -> bool:
    if left is None or right is None:
        if op == "==":
            return left == right
        if op == "!=":
            return left != right
        return False
    if op == "==":
        return left == right
    if op == "!=":
        return left != right
    try:
        if op == "<":
            return left < right
        if op == "<=":
            return left <= right
        if op == ">":
            return left > right
        if op == ">=":
            return left >= right
    except TypeError:
        return False
    raise ConditionSyntaxError(f"Unsupported operator: {op}")


def evaluate_condition(condition: str, answers: dict[str, Any]) -> bool:
    """Safely evaluate a rule condition expression against user answers without eval."""
    cleaned = condition.strip()
    if not cleaned or cleaned.lower() == "always":
        return True
    if cleaned.lower() == "never":
        return False
    tokens = _tokenize_condition(cleaned)
    return _SafeConditionParser(tokens, answers).parse()


def load_rules(rules_path: Path = DEFAULT_RULES_PATH) -> list[Rule]:
    """Rules from one file, or from every *_rules.json file in a folder."""
    files = sorted(rules_path.glob("*_rules.json")) if rules_path.is_dir() else [rules_path]
    rules: list[Rule] = []
    for f in files:
        rules.extend(Rule.model_validate(item) for item in json.loads(f.read_text(encoding="utf-8")))
    return rules


def load_sources(sources_path: Path = DEFAULT_SOURCES_PATH) -> dict[str, Source]:
    raw = json.loads(sources_path.read_text(encoding="utf-8"))
    sources = [Source.model_validate(item) for item in raw]
    return {src.id: src for src in sources}


def filter_applicable_rules(
    rules: list[Rule],
    service: str,
    answers: dict[str, Any],
) -> list[Rule]:
    """Return rules matching the requested service whose condition holds."""
    applicable: list[Rule] = []
    for rule in rules:
        if rule.service != service:
            continue
        if evaluate_condition(rule.condition, answers):
            applicable.append(rule)
    return applicable


def _rule_embedding_text(rule: Rule) -> str:
    docs = ", ".join(rule.required_docs) if rule.required_docs else "none"
    fields = ", ".join(rule.fields) if rule.fields else "none"
    return (
        f"{rule.id}: {rule.title}. Type: {rule.requirement_type}. "
        f"Docs: {docs}. Fields: {fields}. Excerpt: {rule.excerpt}"
    )


def _rule_text_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def _document_query_text(doc: ExtractedDocument) -> str:
    field_bits = [
        f"{f.name}={f.value}" for f in doc.fields if f.value is not None
    ]
    return (
        f"Document type: {doc.doc_type}. Language: {doc.language_detected}. "
        f"Fields: {', '.join(field_bits) if field_bits else 'none'}."
    )


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def load_or_compute_rule_embeddings(
    rules: list[Rule],
    cache_path: Path = DEFAULT_EMBEDDINGS_CACHE,
    embed_fn: Callable[[list[str]], list[list[float]]] = default_embed,
) -> dict[str, list[float]]:
    """Embed rule text once and cache vectors to data/rules/.embeddings.json."""
    cache: dict[str, dict[str, Any]] = {}
    if cache_path.exists():
        try:
            cache = json.loads(cache_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            cache = {}

    missing_rules: list[tuple[Rule, str, str]] = []
    vectors: dict[str, list[float]] = {}

    for rule in rules:
        text = _rule_embedding_text(rule)
        text_hash = _rule_text_hash(text)
        entry = cache.get(rule.id)
        if entry and entry.get("hash") == text_hash and isinstance(entry.get("vector"), list):
            vectors[rule.id] = entry["vector"]
        else:
            missing_rules.append((rule, text, text_hash))

    if missing_rules:
        texts_to_embed = [text for _, text, _ in missing_rules]
        new_vectors = embed_fn(texts_to_embed)
        for (rule, _, text_hash), vec in zip(missing_rules, new_vectors):
            vectors[rule.id] = vec
            cache[rule.id] = {"hash": text_hash, "vector": vec}
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        cache_path.write_text(json.dumps(cache, indent=2), encoding="utf-8")

    return vectors


def retrieve_related_rules_for_documents(
    rules: list[Rule],
    documents: list[ExtractedDocument],
    top_k: int = 3,
    cache_path: Path = DEFAULT_EMBEDDINGS_CACHE,
    embed_fn: Callable[[list[str]], list[list[float]]] = default_embed,
) -> dict[str, list[tuple[str, float]]]:
    """Return top-k related rule IDs and similarity scores for each extracted document."""
    if not rules or not documents:
        return {}
    rule_vectors = load_or_compute_rule_embeddings(
        rules, cache_path=cache_path, embed_fn=embed_fn
    )
    doc_queries = [_document_query_text(doc) for doc in documents]
    doc_vectors = embed_fn(doc_queries)

    related: dict[str, list[tuple[str, float]]] = {}
    for idx, (doc, doc_vec) in enumerate(zip(documents, doc_vectors)):
        doc_key = doc.source_filename or f"{doc.doc_type}_{idx}"
        scored: list[tuple[str, float]] = []
        for rule in rules:
            r_vec = rule_vectors.get(rule.id)
            if r_vec is not None:
                scored.append((rule.id, round(cosine_similarity(doc_vec, r_vec), 4)))
        scored.sort(key=lambda item: item[1], reverse=True)
        related[doc_key] = scored[:top_k]
    return related

"""Cache publisher-keyed, explained MCQs and follow the subject index's own pagination."""

import gzip
import hashlib
import json
import os
import random
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urljoin, urlsplit, parse_qs, urlencode

import requests
from lxml import html

ROOT = "https://www.examveda.com/"
CACHE = Path(__file__).resolve().parents[1] / ".cache/competitive/examveda"
CACHE.mkdir(parents=True, exist_ok=True)
COURSES = {
    "history": "history",
    "geography": "geography",
    "political-science": "polity",
    "general-knowledge": "general-knowledge",
    "banking-awareness": "economy",
    "commerce": "commerce",
    "management": "management",
    "sociology": "sociology",
    "psychology": "psychology",
    "mass-communication-and-journalism": "communication",
    "competitive-english": "english",
    "arithmetic-ability": "aptitude",
    "competitive-reasoning": "reasoning",
    "agriculture": "agriculture",
    "law": "law",
    "general-science": "science",
    "state-gk": "regional-studies",
    "civil-engineering": "civil-engineering",
    "electrical-engineering": "electrical-engineering",
    "mechanical-engineering": "mechanical-engineering",
    "computer-fundamentals": "digital-literacy",
}
local = threading.local()


def download(url):
    if not hasattr(local, "session"):
        local.session = requests.Session()
        local.session.headers["User-Agent"] = (
            "QuizBattle educational content pipeline/1.0"
        )
    for attempt in range(4):
        try:
            r = local.session.get(url, timeout=(8, 30))
            if r.status_code in (404, 410):
                return html.fromstring("<main></main>")
            r.raise_for_status()
            return html.fromstring(
                r.content,
                parser=html.HTMLParser(
                    encoding=(
                        r.encoding
                        if r.encoding and r.encoding.lower() != "iso-8859-1"
                        else "utf-8"
                    )
                ),
            )
        except requests.RequestException:
            if attempt == 3:
                raise
            time.sleep(2**attempt + random.random())


def by_class(node, name):
    return node.xpath(
        './/*[contains(concat(" ",normalize-space(@class)," ")," ' + name + ' ")]'
    )


def text(node):
    for br in node.xpath(".//br"):
        br.tail = " " + (br.tail or "")
    for tag in node.xpath(".//sup|.//sub"):
        tag.text = ("^(" if tag.tag == "sup" else "_(") + (tag.text or "")
        tag.tail = ")" + (tag.tail or "")
    return " ".join(node.text_content().split())


def entries(doc):
    rows = []
    for box in by_class(doc, "question-box"):
        try:
            stem = by_class(box, "question-text")[0]
            opts = by_class(box, "question-option")
            rationale = by_class(box, "question-solution-body")[0]
            if any(
                n.xpath(".//img|.//svg|.//table|.//math")
                for n in [stem, rationale, *opts]
            ):
                continue
            if [opt.get("data-option") for opt in opts] != ["1", "2", "3", "4"]:
                continue
            answer = int(box.get("data-correct-answer")) - 1
            key = text(by_class(box, "question-answer")[0])
            if not 0 <= answer < 4 or not re.fullmatch(
                r"Answer:\s*Option\s+" + "ABCD"[answer], key, re.I
            ):
                continue
            locator = by_class(box, "question-actions")[0].xpath(".//a[@href]/@href")[0]
            qid = box.get("data-question-id")
            if (
                not qid.isdigit()
                or urlsplit(locator).netloc != "www.examveda.com"
                or not locator.rstrip("/").endswith("-" + qid)
            ):
                continue
            explanation = text(rationale)
            if len(explanation) < 20 or re.search(
                r"no (?:answer )?(?:description|explanation|solution)|not (?:available|provided) (?:for|yet)|discussion (?:above|below)|view (?:the )?answer|please (?:comment|discuss)",
                explanation,
                re.I,
            ):
                continue
            rows.append(
                dict(
                    key=qid,
                    prompt=text(stem),
                    options=[text(by_class(n, "option-text")[0]) for n in opts],
                    answer=answer,
                    explanation=explanation,
                    url=locator,
                )
            )
        except (IndexError, ValueError, TypeError):
            continue
    return rows


def topic_index(course):
    url = ROOT + "mcq-question-on-" + course + "/"
    doc = download(url)
    result = []
    for a in by_class(doc, "category-chapter-list-item"):
        u = urljoin(ROOT, a.get("href", "")).split("?")[0]
        if (
            urlsplit(u).netloc != "www.examveda.com"
            or "practice-mcq-question-on-" not in u
        ):
            continue
        title = " ".join(a.text_content().split()).split("Practice MCQ")[0].strip()
        if not title or re.search(
            r"biotech|microbiology|military|weapon|explosive|terrorism|pesticide|pharmacology|cyber|network security",
            u,
            re.I,
        ):
            continue
        result.append((course, title, u))
    return result


def collect(job):
    course, title, base, section, page = job
    query = {}
    if section > 1:
        query["section"] = section
    if page > 1:
        query["page"] = page
    url = base + ("?" + urlencode(query) if query else "")
    path = CACHE / (hashlib.sha256(url.encode()).hexdigest() + ".json.gz")
    if path.exists():
        with gzip.open(path, "rt") as f:
            data = json.load(f)
    else:
        doc = download(url)
        links = set()
        for href in doc.xpath(
            '//a[contains(@href,"page=") or contains(@href,"section=")]/@href'
        ):
            target = urlsplit(urljoin(url, href))
            if (
                target.netloc != "www.examveda.com"
                or target.path != urlsplit(base).path
            ):
                continue
            args = parse_qs(target.query)
            try:
                links.add(
                    (int(args.get("section", [1])[0]), int(args.get("page", [1])[0]))
                )
            except ValueError:
                continue
        data = dict(
            course=course,
            topic=title,
            base=base,
            url=url,
            rows=entries(doc),
            links=sorted(links),
        )
        tmp = path.with_suffix(".tmp")
        with gzip.open(tmp, "wt") as f:
            json.dump(data, f, ensure_ascii=False)
        os.replace(tmp, path)
    return [(course, title, base, s, p) for s, p in data["links"]], len(data["rows"])


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("--course", action="append", choices=COURSES)
    parser.add_argument("--workers", type=int, default=6, choices=range(1, 9))
    args = parser.parse_args()
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        topics = [
            t for group in pool.map(topic_index, args.course or COURSES) for t in group
        ]
        seen = set()
        jobs = [(*t, 1, 1) for t in topics]
        count = 0
        while jobs:
            unique = []
            for j in jobs:
                key = j[2:]
                if key not in seen:
                    seen.add(key)
                    unique.append(j)
            if not unique:
                break
            jobs = []
            for children, n in pool.map(collect, unique):
                jobs.extend(children)
                count += n
            print(
                len(seen),
                "pages;",
                count,
                "keyed questions with a solution",
                flush=True,
            )

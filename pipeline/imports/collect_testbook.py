"""Collect four-option questions from Testbook's English subject pages with publisher solutions."""

import gzip, hashlib, json, os, re
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import unquote, urlsplit
import requests
from lxml import etree
from collect_examveda import CACHE as EXAM_CACHE, by_class, download, text

CACHE = EXAM_CACHE.parent / "testbook"
CACHE.mkdir(exist_ok=True)
INDEX = "https://testbook.com/sitemaps/mcq/en/mcq-pages-1.xml.gz"
# Match explicit topic names from the publisher's English index.
TOPICS = [
    (
        "mass-communication-and-journalism",
        r"journalism|mass communication|mass media|print media|news reporting|media ethics|development communication|public relations",
    ),
    (
        "political-science",
        r"constitution|parliament|panchayat|democracy|fundamental rights|citizenship|election commission|political|indian polity|governance|legislature|judiciary|municipal|president of india|lok sabha|rajya sabha",
    ),
    (
        "banking-awareness",
        r"economics|economy|monetary|banking|fiscal|reserve bank|inflation|national income|economic|financial markets|foreign exchange|public finance|interest rates|rbi|budget|taxation|balance of payments",
    ),
    (
        "history",
        r"ancient india|ancient history|history|medieval|mughal|maratha|harappan|indus valley|mauryan|national movement|freedom struggle|civil disobedience|indian national congress|world war|industrial revolution",
    ),
    (
        "geography",
        r"geography|geographical|latitude|longitude|monsoon|geomorphology|climatology|oceanography|continent|earthquake|plate tectonics|rivers of|indian rivers|himalaya",
    ),
    (
        "art-culture",
        r"art and culture|indian culture|folk dance|classical dance|indian art|indian literature|festivals|paintings|classical music|architecture in india",
    ),
    (
        "environment",
        r"environment|ecology|ecosystem|biodiversity|pollution|protected areas|national parks|wetlands|conservation|climate change|sustainability|renewable energy",
    ),
    (
        "commerce",
        r"accounting|accountancy|auditing|business finance|ledger|financial statements|cost accounting|balance sheet|cash flow|capital budgeting|working capital|depreciation",
    ),
    (
        "management",
        r"management|marketing|human resources|leadership|entrepreneurship|organisational behaviour",
    ),
    (
        "competitive-english",
        r"english grammar|parts of speech|sentence correction|english vocabulary|synonyms|antonyms|prepositions|adjectives|tenses|english literature|poetry|english language",
    ),
    (
        "law",
        r"contract law|evidence act|civil procedure|jurisprudence|labour law|corporate law|company law|consumer protection|indian contract act|legal reasoning|administrative law",
    ),
    (
        "competitive-reasoning",
        r"logical reasoning|syllogism|blood relation|reasoning|deductive|inductive|number series|coding decoding",
    ),
    (
        "education",
        r"education|pedagogy|classroom|curriculum|teaching|learning theory|learning theories|child development",
    ),
    (
        "psychology",
        r"psychology|cognition|cognitive development|personality theory|psychological",
    ),
    (
        "sociology",
        r"sociology|social institutions|social stratification|social change|socialisation",
    ),
    (
        "agriculture",
        r"agriculture|agricultural|irrigation|soil science|horticulture|agronomy|crop production",
    ),
    (
        "digital-literacy",
        r"computer fundamentals|spreadsheets|computer literacy|word processing|computer basics|microsoft office|ms word|ms excel",
    ),
]
PATTERNS = [(course, re.compile(r"\b(?:" + expr + r")\b")) for course, expr in TOPICS]


def catalog():
    r = requests.get(INDEX, timeout=30)
    r.raise_for_status()
    data = gzip.decompress(r.content) if r.content[:2] == b"\x1f\x8b" else r.content
    urls = etree.fromstring(data).xpath('//*[local-name()="loc"]/text()')
    for url in sorted(set(urls)):
        slug = (
            unquote(url.split("mcq-on-")[-1].split("--")[0]).replace("-", " ").lower()
        )
        for course, pattern in PATTERNS:
            if pattern.search(slug):
                yield course, url
                break


def collect(job):
    course, url = job
    path = CACHE / (hashlib.sha256(url.encode()).hexdigest() + ".json.gz")
    if path.exists():
        return
    doc = download(url)
    rows = []
    topic = " ".join(doc.xpath("string(//h1)").split()).split(" MCQ")[0].strip()
    if not topic or len(topic) > 100:
        return
    for q in by_class(doc, "question-container"):
        try:
            card = by_class(q, "question-card")[0]
            choices = by_class(card, "options-list")[0].xpath("./li")
            if len(choices) != 4 or card.xpath(".//img|.//svg|.//table|.//math"):
                continue
            options = [text(x) for x in choices]
            key = by_class(q, "answer-card")[0].xpath("./div[last()]")[0]
            match = re.fullmatch(r"Option\s+([1-4])\s*:\s*(.+)", text(key), re.I)
            if not match:
                continue
            answer = int(match[1]) - 1
            if options[answer].casefold() != match[2].strip().casefold():
                continue
            canonical = card.xpath('.//h4/a[contains(@href,"/question-answer/")]/@href')
            for e in (
                by_class(card, "options")
                + by_class(card, "question__header")
                + card.xpath("./h4")
            ):
                if e.getparent() is not None:
                    e.drop_tree()
            stem = text(card)
            solution = by_class(q, "solution")[0]
            detail = []
            for part in solution.xpath(".//li[not(.//li)]|./p[not(.//img)]"):
                line = text(part)
                if len(line) < 20 or re.match(
                    r"(?:the )?correct (?:answer|option)|hence[, ]+option|download",
                    line,
                    re.I,
                ):
                    continue
                if sum(map(len, detail)) + len(line) >= 980:
                    break
                detail.append(line)
                if len(detail) >= 3:
                    break
            if not detail:
                continue
            locator = canonical[0] if canonical else url
            key = hashlib.sha256((stem + json.dumps(options)).encode()).hexdigest()[:25]
            rows.append(
                dict(
                    key=key,
                    prompt=stem,
                    options=options,
                    answer=answer,
                    explanation=" ".join(detail),
                    url=locator,
                )
            )
        except (IndexError, TypeError, ValueError):
            continue
    tmp = path.with_suffix(".tmp")
    with gzip.open(tmp, "wt") as f:
        json.dump(dict(course=course, topic=topic, base=url, url=url, rows=rows), f)
    os.replace(tmp, path)


if __name__ == "__main__":
    jobs = list(catalog())
    print("Subject pages:", len(jobs), flush=True)
    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(collect, jobs))

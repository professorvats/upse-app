#!/usr/bin/env python3
"""Pairs the NCERT exemplar MCQs (from the cached chapter text) with their answer keys.

    python3 -I parse_exemplars.py TEXT_DIR ANSWER_DIR SELECTION_JSON > exemplars.json

Text and answers are both already decoded by the pipeline's PDF reader: run `node dump.mjs ANSWER.pdf`
for each answer key first. The answer key restarts its numbering at each chapter and gives MCQs as a
bare letter; a chapter's list ends where the answers turn into prose.
"""
import json
import re
import sys
from pathlib import Path

ITEM = re.compile(r'^(\d{1,2})\.\s+(?=\S)')
ANSWER = re.compile(r'(\d{1,2})\.\s*\(?([a-d])\)?(?=\s|$)')
PAGE = re.compile(r'^\[p\. \d+\]$')
HEADING = re.compile(r'^[^a-z0-9]{0,24}$')


CHAPTER = re.compile(r"(?i)^(?:\s*(?:%\S*#26'4|chapter|\S*#?\s*hapter)\s*\d*|answers?)$", re.M)


def answer_lists(text):
    """The numbered answers of each chapter, in chapter order. Chapter openings are the 'Chapter N'
    heads, which class 10 prints in a broken font that reads like `%*#26'4`."""
    pages = re.split(r'(?=\[p\. \d+\])', text)
    chapters = {}
    number = None
    current = []
    for page in pages:
        lines = [line.strip() for line in page.split('\n')]
        lines = [line for line in lines if line and not PAGE.match(line)]
        for line in lines[:2]:
            plain = re.sub(r'[\x00-\x1f\x7f]', '', line)
            found = re.search(r'(?:%\S*#26|chapter|\S*#?\s*hapter)\s*(\d+)', plain, re.I)
            if found:
                opening = int(found.group(1))
            elif re.match(r"(?i)^(?:%\S*#26'4|chapter|\S*#?\s*hapter)", line):
                # Class 10 prints the chapter number as one control character after the head.
                # Digits are encoded as 0x12 + the digit, so '10' arrives as \x13\x12.
                digits = ''.join(chr(0x30 + ord(char) - 0x12) for char in line if ord(char) < 32)
                opening = int(digits) if digits.isdigit() else None
            else:
                opening = None
            if opening is not None:
                if current and number is not None:
                    chapters[number] = current
                number, current = opening, []
                break
        current.extend(lines)
    if current and number is not None:
        chapters[number] = current
    lists = {}
    for chapter, lines in chapters.items():
        flat = re.sub(r'\s+', ' ', ' '.join(lines))
        answers = {}
        position = 0
        while True:
            found = re.compile(rf'(?<![\d.]){len(answers) + 1}\.\s*\(?([a-d])\)?(?![a-z])').search(flat, position)
            if not found:
                break
            answers[len(answers) + 1] = found.group(1)
            position = found.end()
        lists[chapter] = answers
    return lists


def extract(text):
    """The chapter's numbered items up to the descriptive sections, cut at each number in turn: the
    pipeline stores a page as paragraphs, so an item is not a line."""
    flat = re.sub(r'\s+', ' ', re.sub(r'\[p\. \d+\]', ' ', text)).strip()
    end = re.search(r'(very short answer|short answer|long answer)', flat, re.I)
    region = flat[:end.start()] if end else flat
    items = []
    expected = 1
    while True:
        found = re.search(rf'(?:^|(?<=[.?!:;) ])){expected}\.\s+(?=\S)', region)
        if not found:
            break
        following = re.search(rf'(?:^|(?<=[.?!:;) ])){expected + 1}\.\s+(?=\S)', region[found.end():])
        stop = found.end() + following.start() if following else len(region)
        items.append(region[found.end():stop].strip())
        expected += 1
    return items


def options(text):
    """Splits `prompt (a) ... (b) ... (c) ... (d) ...` into a prompt and four option texts."""
    marks = [match.start() for match in re.finditer(r'\(([a-d])\)', text)]
    if len(marks) < 4:
        return None
    marks = [match for match in re.finditer(r'\(([a-d])\)', text)]
    chosen = []
    seen = set()
    for match in marks:
        if match.group(1) not in seen:
            seen.add(match.group(1))
            chosen.append(match)
    if [match.group(1) for match in chosen] != list('abcd'):
        return None
    prompt = text[:chosen[0].start()].strip()
    opts = []
    for order, match in enumerate(chosen):
        end = chosen[order + 1].start() if order < 3 else len(text)
        option = re.split(r'(?i)(very short answer|short answer|long answer|5JQTV|#PUYGT)', text[match.end():end])[0]
        opts.append(re.sub(r'\s+', ' ', option).strip())
    if len(prompt) < 15 or min(len(option) for option in opts) < 1:
        return None
    return {'prompt': prompt, 'options': opts}


def main():
    text_dir, answer_dir, selection = sys.argv[1:4]
    books = [book for book in json.load(open(selection))['books'] if book.get('kind') == 'exemplar']
    records = []
    for book in books:
        path = Path(answer_dir) / f'{book["code"]}-an.txt'
        if not path.exists():
            print(f'{book["id"]}: no answer key', file=sys.stderr)
            continue
        answers = answer_lists(path.read_text())
        chapters = sorted(book['chapters'], key=int)
        if len(answers) != len(chapters):
            print(f'{book["id"]}: {len(answers)} answer chapters for {len(chapters)} chapters', file=sys.stderr)
        kept = 0
        for chapter in chapters:
            key = answers.get(int(chapter))
            if not key:
                print(f'{book["id"]}: no answers for chapter {chapter}', file=sys.stderr)
                continue
            text = Path(text_dir) / book['id'] / f'ch{int(chapter):02d}.txt'
            if not text.exists():
                continue
            items = extract(text.read_text())
            topic = book['chapters'][chapter][1]
            for number, item in enumerate(items[:len(key)], start=1):
                parsed = options(item)
                if not parsed:
                    continue
                klass, subject = book['id'].split('class-')[1].split('-', 1)
                parsed.update(book=book['id'], code=book['code'], klass=int(klass), subject=subject,
                              chapter=int(chapter), chapterTitle=book['chapters'][chapter][0], topic=topic,
                              number=number, answer=key[number],
                              locator=f'Exemplar class {klass} {subject}, chapter {chapter}, Q{number}')
                records.append(parsed)
                kept += 1
        print(f'{book["id"]}: {kept} MCQs', file=sys.stderr)
    json.dump(records, sys.stdout, ensure_ascii=False)


if __name__ == '__main__':
    main()

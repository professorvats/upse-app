#!/usr/bin/env python3
"""Parses the English pages of a UPSC Civil Services Prelims GS Paper I from tesseract output into JSON.

    python3 -I parse_upsc.py 2016 /path/to/ocr/2016 > upsc-2016.json

Each page is one `p-NN.txt`; the PDF interleaves the Hindi pages, which are dropped by testing how
many of the page's words are common English ones. Options are recognised by position because the
brackets OCR badly (`fa)`, `(b})`, `{d)`), so a question is kept only when it has exactly four.
"""
import json
import re
import sys
from pathlib import Path

COMMON = set('the of which following and is are in to with statement statements correct answer only '
             'for on not it was were has have had been by this that from india indian'.split())
PTO = re.compile(r'^\W*P\.?\s*T\.?\s*O\.?\W*$')
NUMBER = re.compile(r'^(\d{1,3})\.\s*(?=\S)')
INLINE = re.compile(r'[‘\'"“”{(\[]+\s*([a-z]{1,2})\s*[)}\]]')
RUNNING_NUMBER = re.compile(r'\s(\d{1,3})\.\s+(?=[A-Z‘\"(])')
LETTERS = 'abcd'


def split_inline(line):
    """tesseract keeps several short options on one line (`(a) 1 only (b) 2 only (c) ...`), so every
    option marker after the first word of a line starts its own line."""
    cuts = [0] + [match.start() + 1 for match in RUNNING_NUMBER.finditer(line)] + \
        [match.start() for match in INLINE.finditer(line)
                  if option_letter(match) and match.start() > 0]
    return [line[first:end].strip() for first, end in zip(cuts, cuts[1:] + [len(line)]) if line[first:end].strip()]


OPTION = re.compile(r'^\s*[{(\[]?\s*[{(\[]?\s*([a-z]{1,2})\s*[)}\]]\s*(.*)$', re.I)
NOTICE = re.compile(r'^(B-[A-Z]+-[A-Z]+-[A-Z]+/\d+[A-Z]?|[A-Z]-[A-Z]{2,}-[A-Z]-[A-Z]+/\d+[A-Z]?)\s*$')
LETTERS = 'abcd'


def expand(lines):
    for line in lines:
        yield from split_inline(line)


def english(page):
    words = re.findall(r'[a-z]{2,}', page.lower())
    return len(words) >= 40 and sum(word in COMMON for word in words) / len(words) >= 0.12


def option_letter(match):
    """`fa)` is a broken `(a)`, `(ce)` a `(c)`."""
    letters = match.group(1).lower().lstrip('feli1{|')
    return {'ce': 'c', 'ad': 'd', 'da': 'd', 'cl': 'd', 'dd': 'd'}.get(letters, letters if letters in LETTERS else None)


FOOTER = re.compile(r'\b[A-Z]{2,6}[~-][A-Z][~-][A-Z0-9]{2,6}/[0-9A-Z]+\b|\b\d{1,3}\.\s*\d{1,3}\.\s*(?:\([^)]{0,12}\)\s*)?$')
NUMBER_RUN = re.compile(r'\b(?:\d{1,3}\.\s*){2,}(?:\([^)]{0,12}\)\s*)?$')


def clean(text):
    text = re.sub(r'\s+', ' ', text).strip()
    text = re.sub(r'(\w)- (\w)', r'\1\2', text)
    return NUMBER_RUN.sub('', FOOTER.sub('', text)).strip()


def split_pages(lines):
    """Cuts the text at a question number once the previous question has its options. Statements are
    numbered too, but they precede the options, so they cannot cut. A page can start mid-question,
    in which case its opening fragment has no number and is dropped."""
    questions = []
    current = []
    number = None
    for line in expand(lines):
        if NOTICE.match(line) or PTO.match(line):
            continue
        marks = sum(1 for item in current if (match := OPTION.match(item)) and option_letter(match))
        found = NUMBER.match(line)
        opens = bool(found) and (marks >= 4 or (marks == 3 and int(found.group(1)) > 5) or
                                (not questions and not current))
        if opens and current and number is not None and 0 <= int(found.group(1)) - number < 6:
            questions.append(current)
            current = []
        if current or opens:
            if not current:
                number = int(found.group(1)) if found else None
            current.append(line)
    if current:
        questions.append(current)
    return questions


def parse_question(lines):
    """Splits one question into prompt and four options; fewer than four option lines is a loss."""
    marks = [(index, option_letter(match)) for index, line in enumerate(lines)
             if (match := OPTION.match(line)) and option_letter(match)]
    if len(marks) > 4:
        return []
    if len(marks) != 4:
        return []
    first = marks[0][0]
    prompt = clean(' '.join(lines[:first]))
    options = []
    for order, (index, _) in enumerate(marks):
        end = marks[order + 1][0] if order < 3 else len(lines)
        text = clean(' '.join([OPTION.match(lines[index]).group(2)] + lines[index + 1:end]))
        options.append(text)
    return [{'prompt': prompt, 'options': options}]


def parse(pages):
    lines = [line for page in pages for line in expand(page.split('\n'))]
    questions = []
    for block in split_pages(lines):
        questions.extend(parse_question(block))
    return questions


def main():
    year = int(sys.argv[1])
    folder = Path(sys.argv[2])
    pages = sorted(folder.glob('p-*.txt'))
    english_pages = [path for path in pages if english(path.read_text(errors='replace'))]
    questions = parse([path.read_text(errors='replace') for path in english_pages])
    kept = []
    for question in questions:
        number = len(kept) + 1
        if len(question['prompt']) < 15 or min(len(option) for option in question['options']) < 1 or \
                max(len(question['prompt']) + sum(map(len, question['options'])), 0) > 2500:
            print(f'  dropped: {question["prompt"][:70]!r}', file=sys.stderr)
            continue
        question.update(number=number, paper='UPSC CSE Prelims GS Paper I', paperYear=year,
                        locator=f'GS Paper I {year}, Q{number}')
        kept.append(question)
    print(f'{year}: {len(pages)} pages, {len(english_pages)} English, {len(kept)} of 100 questions',
          file=sys.stderr)
    json.dump(kept, sys.stdout, ensure_ascii=False)


if __name__ == '__main__':
    main()

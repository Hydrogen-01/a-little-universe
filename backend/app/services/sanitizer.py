"""HTML and XSS Sanitization Service.

Provides robust, zero-dependency sanitization for user-contributed birthday wishes
and display names, preventing stored XSS, script injection, and markup tampering.
"""

from html.parser import HTMLParser
import re
from typing import Optional


class _HTMLStripper(HTMLParser):
    """HTML Parser that strips tags and discards script/style content completely."""

    def __init__(self):
        super().__init__()
        self.reset()
        self.fed = []
        self._skip_content = 0

    def handle_starttag(self, tag: str, attrs):
        if tag.lower() in ("script", "style", "noscript", "iframe", "object", "embed"):
            self._skip_content += 1

    def handle_endtag(self, tag: str):
        if tag.lower() in ("script", "style", "noscript", "iframe", "object", "embed"):
            if self._skip_content > 0:
                self._skip_content -= 1

    def handle_data(self, data: str):
        if self._skip_content == 0:
            self.fed.append(data)

    def get_data(self) -> str:
        return "".join(self.fed)


def sanitize_message(text: str) -> str:
    """Sanitize birthday wish text message.
    
    Guarantees:
    - Strips all HTML/XML tags.
    - Completely discards script and style blocks.
    - Normalizes excessive whitespace and line breaks.
    - Preserves harmless punctuation, emojis, and multi-lingual characters.
    """
    if not text:
        return ""

    # Parse and strip tags
    stripper = _HTMLStripper()
    stripper.feed(text)
    clean_text = stripper.get_data()

    # Normalize carriage returns and excessive consecutive newlines (max 2 consecutive)
    clean_text = clean_text.replace("\r\n", "\n").replace("\r", "\n")
    clean_text = re.sub(r"\n{3,}", "\n\n", clean_text)

    # Strip leading/trailing whitespace
    return clean_text.strip()


def sanitize_display_name(name: Optional[str]) -> Optional[str]:
    """Sanitize contributor display name.
    
    Guarantees:
    - Strips all HTML tags and script content.
    - Eliminates all newlines, tabs, and non-printable control characters.
    - Collapses multiple whitespace characters to single spaces.
    - Returns None if empty or composed solely of whitespace.
    """
    if not name:
        return None

    stripper = _HTMLStripper()
    stripper.feed(name)
    clean_name = stripper.get_data()

    # Remove all control characters and linebreaks
    clean_name = re.sub(r"[\r\n\t\x00-\x1f\x7f-\x9f]", " ", clean_name)
    # Collapse multiple spaces
    clean_name = re.sub(r"\s+", " ", clean_name).strip()

    return clean_name if clean_name else None

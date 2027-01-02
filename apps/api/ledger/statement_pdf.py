"""Printable personal balances. Only local artwork and licensed fonts are embedded."""

from pathlib import Path

from django.views.decorators.debug import sensitive_variables
from fpdf import FPDF
from fpdf.errors import FPDFException

from .statement_data import StatementTooLarge, amount

ROOT = Path(__file__).parent
ART = ROOT / "email_assets"
FONTS = ROOT / "assets"
INK, GREY, LINE = "#19191B", "#616169", "#E5E5E7"
RED, GREEN = "#B43326", "#176B46"
LEFT, RIGHT, BOTTOM = 42, 553, 762
MAX_PDF_BYTES = 3 * 1024 * 1024


class StatementRenderError(Exception):
    """A single document could not be produced. Never expose its contents."""


class Statement(FPDF):
    def __init__(self, date, settled):
        super().__init__(unit="pt", format="A4")
        self.date = date
        self.settled = settled
        self.set_title(f"MeroSplit balances · {date}")
        self.set_author("MeroSplit")
        self.set_auto_page_break(False)
        self.set_margins(0, 0, 0)
        self.c_margin = 0
        self.add_font("Stack", fname=FONTS / "StackSansText.ttf", variations={"wght": 420})
        self.add_font("Stack", style="B", fname=FONTS / "StackSansText.ttf", variations={"wght": 610})
        self.add_font("Devanagari", fname=FONTS / "NotoSansDevanagari.ttf")
        self.add_font("Emoji", fname=FONTS / "NotoEmoji.ttf")
        self.set_fallback_fonts(["Devanagari", "Emoji"], exact_match=False)
        self.set_text_shaping(True)
        self.set_line_width(0.7)
        self.set_draw_color(LINE)
        self.add_page()

    def label(self, x, y, text, size=12, color=INK, bold=False, right=False, width=None):
        self.set_font("Stack", "B" if bold else "", size)
        if width and self.get_string_width(text) > width:
            self.set_font_size(size * width / self.get_string_width(text))
        self.set_text_color(color)
        self.set_xy(LEFT if right else x, y)
        self.cell(x - LEFT if right else RIGHT - x, size * 1.25, text, align="R" if right else "L")

    def name(self, text):
        # Avoid missing glyphs silently turning a payment recipient into a different name.
        if any(c not in "\u200d\ufe0e\ufe0f" and not any(ord(c) in font.cmap for font in self.fonts.values())
               for c in text):
            return "(see name in MeroSplit)"
        return text

    def lines(self, text, width, size, bold=False):
        self.set_font("Stack", "B" if bold else "", size)
        self.set_xy(LEFT, 0)
        return self.multi_cell(width, size * 1.35, text, align="L", dry_run=True, output="LINES")

    def header(self):
        if self.page_no() > 200:
            raise StatementTooLarge()
        first = self.page_no() == 1
        self.set_fill_color("#FFF8E9")
        self.rect(0, 0, self.w, 143 if first else 72, "F")
        self.image(ART / "merosplit-mark.png", LEFT, 26, 18)
        self.label(LEFT + 24, 26, "MeroSplit", 15, bold=True)
        if first:
            art = "settled" if self.settled else "wallet"
            self.image(ART / f"statement-{art}.png", RIGHT - 149, 13, 153)
            self.label(LEFT, 60, "Your balances", 29, bold=True)
            self.label(LEFT, 102, f"As of {self.date}", 12, GREY)
            self.cursor = 164
        else:
            self.label(RIGHT, 28, f"Balances as of {self.date}", 11, GREY, right=True)
            self.cursor = 92

    def footer(self):
        self.line(LEFT, 781, RIGHT, 781)
        self.label(LEFT, 792, "Check the latest balances in MeroSplit before paying.", 10, GREY)
        self.label(LEFT, 808, "Payments are recorded by members and aren’t verified by a bank.", 10, GREY)
        self.label(RIGHT, 792, f"Page {self.page_no()}", 10, GREY, right=True)

    def section_title(self, section, continued=False):
        color = RED if section["kind"] == "out" else GREEN
        self.label(LEFT, self.cursor + 3, section["label"] + (" (continued)" if continued else ""), 17, bold=True)
        if not continued:
            self.label(RIGHT, self.cursor, section["total"], 21, color, bold=True, right=True, width=290)
        self.cursor += 37
        self.line(LEFT, self.cursor, RIGHT, self.cursor)

    def phrases(self, items):
        """Wrap between whole amounts so the label stays with the number."""
        self.set_font("Stack", "", 11)
        lines = []
        for item in items:
            if lines and self.get_string_width(lines[-1] + "   ·   " + item) <= 502:
                lines[-1] += "   ·   " + item
            else:
                lines.append(item)
        return lines

    def section(self, section):
        outgoing = section["kind"] == "out"
        for i, row in enumerate(section["rows"]):
            names = self.lines(self.name(row["name"]), 315, 14, True)
            detail = self.phrases(row["explanation"])
            payments = []
            for person, value in row["payments"]:
                parts = self.lines(("To " if outgoing else "From ") + self.name(person), 335, 12)
                payments.append((parts, amount(value) if len(row["payments"]) > 1 else ""))
            height = 23 + 19 * len(names) + 16 * len(detail) + sum(17 * len(p[0]) for p in payments)
            if self.cursor + min(height, 555) + (37 if not i else 0) > BOTTOM:
                self.add_page()
                self.section_title(section, continued=bool(i))
            elif not i:
                self.section_title(section)
            self.cursor += 10
            self.label(RIGHT, self.cursor, row["amount"], 14, bold=True, right=True, width=180)
            for name in names:
                self.label(LEFT, self.cursor, name, 14, bold=True)
                self.cursor += 19
            for line in detail:
                self.label(LEFT, self.cursor, line, 11, GREY)
                self.cursor += 16
            self.cursor += 2
            for parts, value in payments:
                if self.cursor + len(parts) * 17 > BOTTOM:
                    self.add_page()
                    self.section_title(section, continued=True)
                    self.cursor += 10
                    for name in names:
                        self.label(LEFT, self.cursor, name, 14, bold=True)
                        self.cursor += 19
                if value:
                    self.label(RIGHT, self.cursor, value, 12, right=True, width=160)
                for line in parts:
                    self.label(LEFT, self.cursor, line, 12, RED if outgoing else GREEN)
                    self.cursor += 17
            self.cursor += 10
            self.line(LEFT, self.cursor, RIGHT, self.cursor)
        self.cursor += 20


@sensitive_variables()
def statement_pdf(date, sections, settled):
    try:
        return _render(date, sections, settled)
    except (FPDFException, ValueError, OSError) as exc:
        raise StatementRenderError() from exc


def _render(date, sections, settled):
    pdf = Statement(date, bool(settled) and not sections)
    for section in sections:
        pdf.section(section)
    if not sections:
        pdf.label(LEFT, pdf.cursor, "You’re all settled up" if settled else "No shared balances yet", 20, bold=True)
        pdf.cursor += 40
    if settled:
        if pdf.cursor + 56 > BOTTOM:
            pdf.add_page()
        noun = "group" if len(settled) == 1 else "groups"
        other = "other " if sections else ""
        pdf.label(LEFT, pdf.cursor, f"Your balance is ₹0.00 in {len(settled)} {other}{noun}.", 12, GREEN)
        pdf.cursor += 22
        for line in pdf.lines("   ·   ".join(map(pdf.name, settled)), 502, 11):
            if pdf.cursor + 16 > BOTTOM:
                pdf.add_page()
                pdf.label(LEFT, pdf.cursor, "Settled groups (continued)", 13, GREEN)
                pdf.cursor += 24
            pdf.label(LEFT, pdf.cursor, line, 11, GREY)
            pdf.cursor += 16
    data = bytes(pdf.output())
    if len(data) > MAX_PDF_BYTES:
        raise StatementTooLarge()
    return data

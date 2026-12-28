"""Build the founding-client agreement (pay after results, first three clients) from the standard one.

Reads make_agreement.py in the client-docs source folder, swaps only the passages listed in EDITS
(each must match exactly once, so a change to the standard agreement can't slip past), and writes:
  netlify/functions/docs/EDIFY_Client_Agreement_v1.3F.pdf   the PDF that gets signed
  netlify/functions/docs/agreement-fields-founding.mjs      field positions
  netlify/functions/docs/agreement-founding-html.mjs        the same text for /start/

Nothing is written under site/, so the terms are only reachable with the founding link.

    python3 scripts/founding_agreement.py /mnt/project-files/client-docs/source     (needs reportlab, pdfplumber)
"""
import json, pathlib, sys, tempfile, types

sys.dont_write_bytecode = True
HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent / "netlify" / "functions" / "docs"
VERSION, DATE = "1.3F", "December 28, 2026"

# (old, new): Python source text of make_agreement.py
EDITS = [
    # Keep section headings on the same page as their first paragraph.
    ('leading=16, textColor=GR, spaceBefore=10, spaceAfter=5)', 'leading=16, textColor=GR, spaceBefore=10, spaceAfter=5, keepWithNext=1)'),
    ('VERSION = "Version 1.3 · December 27, 2026"', f'VERSION = "Version {VERSION} · {DATE}"'),
    ('title="EDIFY Client Services Agreement v1.3"', f'title="EDIFY Client Services Agreement v{VERSION} (founding client)"'),
    ('"The 30-Day Estimating Transformation")\n    else:', '"The 30-Day Estimating Transformation · Founding client")\n    else:'),
    # Summary table
    ('["Deposit", "$2,500, paid at secure Stripe checkout right after you sign"]', '["Due at signing", "$0"]'),
    ('["Balance", "$2,500, invoiced by Stripe when the deposit is paid; due within 14 days and before bootcamp Day 1"]',
     '["When it is due", "$5,000, after your 30-day Payback Score shows at least $5,000, or if you stop taking part after training starts (Sections 4 and 5(c))"]'),
    # Short version
    ('You sign this Agreement, then pay a $2,500 deposit. The $2,500 balance is due within "\n           "14 days and before your first training day. We audit',
     'You are one of EDIFY\'s first three founding clients, so you pay nothing to start. We audit'),
    ('If you do the work and the Program does not "\n           "put at least $5,000 back in your business in 30 days, in hours saved and profit found, we refund your fee (Section 6). "',
     'If the Program puts at least $5,000 back in your "\n           "business in 30 days, in hours saved and profit found, you pay the $5,000 fee. If you do the work and it does not, you owe nothing (Section 6). "\n           "If you stop taking part after training starts, the fee is due (Section 5(c)). In return, you let us publish your before-and-after numbers (Section 12). "'),
    ('The Program starts only after this Agreement is signed and the deposit is paid.', 'The Program starts once this Agreement is signed.'),
    # 1(i) and 2
    ('as set out in Section 5(c).', 'as set out in Section 5(d).'),
    ('After you sign and pay the deposit, we send', 'After you sign, we send'),
    # 4
    ('"The Program fee is $5,000 USD, paid through our payment processor, Stripe, in two parts: a $2,500 deposit through the payment link we "\n            "send after you sign, and a $2,500 balance that Stripe invoices by email when the deposit is paid, due within 14 days and in any case "\n            "before bootcamp Day 1. We may hold the bootcamp until the balance is paid. Prices do not include any sales tax that applies; any tax due "\n            "is shown at checkout.',
     '"The Program fee is $5,000 USD. Nothing is due when you sign or during the 30 days. The full fee becomes due only (1) when the Payback Score "\n            "confirmed under Section 6(g) is at least $5,000, or (2) under Section 5(c). EDIFY then sends one invoice for $5,000 through our payment "\n            "processor, Stripe, due within 7 days. Prices do not include any sales tax that applies; any tax due is shown on the invoice.'),
    # 5
    ('f"<b>3-day cancellation.</b> You may cancel for a full refund by emailing {E} within 3 business days of paying the deposit."',
     'f"<b>Before bootcamp Day 1.</b> You may cancel for any reason by emailing {E}, and you owe no fee."'),
    ('"After that, because the Program is custom work built from your own jobs, fees are not refundable, except under the guarantee in "\n        "Section 6, or if EDIFY cannot deliver the bootcamp within 90 days of signing for reasons of its own, in which case we refund the fee in full."',
     '"<b>If EDIFY does not deliver.</b> If EDIFY cannot deliver the bootcamp within 90 days of signing for reasons of its own, or does not complete the Program, you owe no fee.",\n'
     '        "<b>If you stop taking part.</b> This arrangement depends on both sides doing the work. If, after bootcamp Day 1, you cancel, or you miss a condition in "\n        "Section 6(e) and do not put it right within 7 days of our written notice, the full Program fee becomes due, because we can no longer "\n        "measure a result. We will always send that notice first and offer to help you catch up. A condition that can no longer be met, such as a log entry "\n        "already late, counts as put right if you complete it within those 7 days and meet the conditions from then on. Having "\n        "fewer than 8 qualifying jobs is not a missed condition if you logged every one you had; we score the jobs you had."'),
    ('including if you "\n        "receive a refund under the guarantee in Section 6.', 'including if you "\n        "owe no fee under Section 6.'),
    ('including any cancellation or refund under Section 5(a) "\n        "or 5(b), you return the DISTO in working condition at your cost within 14 days, or EDIFY deducts $200 from any refund or invoices you for $200."',
     'including any cancellation under Section 5(a) "\n        "or 5(c), you return the DISTO in working condition at your cost within 14 days, or EDIFY invoices you for $200."'),
    ('"Refunds cover only amounts actually paid, and go back to the original payment method within 10 business days.",',
     '"Once a fee is due and paid, it is not refundable, except to correct an error in the Payback Score. Any refund goes back to the original payment method within 10 business days.",'),
    # 6
    ('This headline means exactly the following: if you meet every condition in "\n        "Section 6(e) and the Program does not put at least $5,000 back in your business in the 30 days after bootcamp Day 1, in hours saved and "\n        "profit found as measured by the Payback Score below, EDIFY will refund the Program fee you paid."',
     'This headline means exactly the following: you pay the Program fee after the 30 days, "\n        "and only if the Program put at least $5,000 back in your business in the 30 days after bootcamp Day 1, in hours saved and profit found as "\n        "measured by the Payback Score below. If you met every condition in Section 6(e) and the score is under $5,000, you owe no fee. "\n        "The one exception is Section 5(c), if you stop taking part."'),
    ('responsibility in Section 3 and paid the fee in full; (2)', 'responsibility in Section 3; (2)'),
    ('or skipping any condition above, ends the guarantee."', 'or skipping any condition above, is handled under Section 5(c)."'),
    ('f"<b>If the score is under $5,000,</b> you choose one: (1) a refund, requested by email to {E} by Day 44; or (2) up to 30 more days of free "\n        "coaching (the \\"Extension\\": weekly reviews of up to 30 minutes and checklist reviews; no new macros or bootcamp), after which EDIFY scores "\n        "the Extension period the same way and, if that score is also under $5,000, refunds the fee on a request emailed by Day 65. EDIFY confirms the "\n        "score from the records within 10 business days of your request and refunds the fees you actually paid to the original payment method. Late "\n        "requests are not accepted."',
     'f"<b>Confirming the score.</b> Within 10 business days after Day 30, EDIFY emails you the Payback Score with the worksheet and records behind it. You have "\n        f"5 business days to point out errors by emailing {E}, and we correct any error the records support. The score is confirmed when you accept it or "\n        "that time passes without a reply; if you raise an error, it is confirmed once we have answered it in writing. If the confirmed score is at least "\n        "$5,000, the fee is due under Section 4. If it is under $5,000 and you met the conditions, you owe nothing. You may then ask for up to 30 more days of free "\n        "coaching (the \\"Extension\\": weekly reviews of up to 30 minutes and checklist reviews; no new macros or bootcamp). EDIFY scores the Extension period "\n        "the same way, and the fee is due only if that score is at least $5,000."'),
    ('A chargeback or payment dispute ends "\n        "the guarantee. A', 'A'),
    # 9
    ('On payment in full, you receive a permanent, "\n            "non-exclusive, non-transferable license to use the macros, QC Checklist, PM Job Handoff and other materials inside your own company. "',
     'During the Program, and any Extension, you may "\n            "use the macros, QC Checklist, PM Job Handoff and other materials inside your own company. On payment in full, that becomes a permanent, non-exclusive, non-transferable license. "'),
    ('If your fee is refunded, this license ends and you stop using the materials.', 'If you cancel, or the Program ends with no fee due, this license ends and you stop using the materials.'),
    # 12
    ('and we never share homeowner information, claim details or your job files. You may ask us in writing to stop naming your company in new "\n            "materials; after that, we will use your results only in anonymized form, and materials already published may stay up.")]',
     'and we never share homeowner information, claim details or your job files."),\n'
     '          P("<b>Founding client case study.</b> In exchange for paying after results, you agree that EDIFY may publish one before-and-after case study naming your "\n            "company, with your baseline and Day 30 numbers, and you agree to one call of up to 30 minutes for it. We send you the draft first, and you have "\n            "5 business days to correct any fact. We publish only your real results, and we may say you were a founding client who paid after results. After the case study "\n            "is published, you may ask us in writing to stop naming your company in new materials; materials already published may stay up.")]'),
    # 13
    ("EDIFY's total liability under this Agreement is limited to the fees you paid for the Program.", "EDIFY's total liability under this Agreement is limited to the $5,000 Program fee."),
    # 14 and 16
    ('Sections 5 and 7 through 16 survive', 'Sections 4 through 16 survive'),
    ('the Program summary on page 1, the Stripe checkout details and any written', 'the Program summary on page 1 and any written'),
]


def main(src_dir):
    src_dir = pathlib.Path(src_dir).resolve()
    sys.path[:0] = [str(src_dir), str(HERE)]
    text = (src_dir / "make_agreement.py").read_text()
    for old, new in EDITS:
        if text.count(old) != 1:
            sys.exit(f"Expected exactly one match, found {text.count(old)}. Update EDITS for:\n{old[:160]}")
        text = text.replace(old, new)
    mod = types.ModuleType("make_agreement_founding")
    exec(compile(text, "make_agreement (founding)", "exec"), mod.__dict__)

    from agreement_fields import read_fields
    from sync_agreement import render
    pdf = OUT / f"EDIFY_Client_Agreement_v{VERSION}.pdf"
    with tempfile.TemporaryDirectory() as t:
        tmp = pathlib.Path(t) / pdf.name
        mod.build(str(tmp))
        pdf.write_bytes(tmp.read_bytes())
    meta = read_fields(pdf, VERSION)
    note = "// Generated by scripts/founding_agreement.py. Do not edit by hand.\nexport default "
    (OUT / "agreement-fields-founding.mjs").write_text(note + json.dumps(meta, indent=1) + ";\n")
    page, _ = render(mod, text)
    page = f'<p class="muted">Version {VERSION} · Effective {DATE}</p>\n' + page
    (OUT / "agreement-founding-html.mjs").write_text(note + json.dumps(page, ensure_ascii=False) + ";\n")
    print(f"{pdf.name}: {meta['pages']} pages, sha256 {meta['sha256'][:12]}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/mnt/project-files/client-docs/source")

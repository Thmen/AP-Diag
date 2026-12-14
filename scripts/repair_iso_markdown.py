"""Repair the spots where MinerU dropped or merged whole passages of a specification.

Each entry is text the PDF prints but the Markdown lost or mangled. The PDF is authoritative, so the
damaged region is rewritten from it verbatim. Replacements are exact-match and confined to the one
place they occur; a pattern that is already repaired is skipped, so the script can be re-run.

This reads and writes `<stem>.revised.md` — never `<stem>.raw.md`, which stays exactly as MinerU
produced it. Run `normalize_iso_markdown.py` first: it recreates the revised file from raw, and this
script then applies the passages that cannot be re-derived.

Nothing here changes the number of Markdown paragraphs, so block numbering (and with it every
translation key `<clause>#<index>`) stays exactly as it was — except where an entry says it merges
paragraphs; the translation memory was re-keyed together with that entry.

Usage:
  uv run --project scripts scripts/repair_iso_markdown.py            # dry run
  uv run --project scripts scripts/repair_iso_markdown.py --apply
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

from iso_viewer_dataset import REPO

DOC_DIRS = {
    "ISO_14229-1-2020": REPO / "autosar/dm/markdown/ISO_14229-1-2020",
    "ISO_13400-2-2019": REPO / "autosar/dm/markdown/ISO_13400-2-2019",
}
MARKDOWN = {spec: d / f"{spec}.revised.md" for spec, d in DOC_DIRS.items()}

# (spec, description, old text, new text) — each replacement must occur exactly once.
FIXES: list[tuple[str, str, str, str]] = [
    (
        "ISO_14229-1-2020",
        "Table A.1: the 24₁₆ row lost its closing sentence",
        # PDF p404 ends the requestSequenceError description with "…the server sends a negative response
        # message with the negative response code 24₁₆ requestSequenceError." MinerU stopped at
        # "…sends a negative response", so the sentence (and its full stop) vanished.
        "<td>the wrong order. EXAMPLE A successful SecurityAccess service specifies a sequence of requestSeed and sendKey as SubFuction in the request messages. If the sequence is sent different by the client, the server sends a negative response</td></tr>",
        "<td>the wrong order. EXAMPLE A successful SecurityAccess service specifies a sequence of requestSeed and sendKey as SubFuction in the request messages. If the sequence is sent different by the client, the server sends a negative response message with the negative response code 2416 requestSequenceError.</td></tr>",
    ),
    # Table A.1 (annex A): the `26₁₆` row spans four table rows; MinerU dropped the `</tr><tr>` before
    # `27₁₆ to 30₁₆`, so that row swallowed the tail of 26's description ("… response codes of the
    # diagnostic services.") and lost its own `ISOSAEReserved` text. PDF p404 has both rows whole.
    (
        "ISO_14229-1-2020",
        "Table A.1: the 27₁₆ row absorbed the tail of the 26₁₆ row",
        # MinerU's own text spells byte values without subscripts (`2716 to 3016`); normalize turns them
        # into `27₁₆ to 30₁₆` later, so these patterns are written against the raw form.
        "<td>request DTCs whenever the above NRC has been received. This NRC is in general supported by "
        "each diagnostic service (except the services mentioned above), as not otherwise stated in the "
        "data link specific</td></tr><tr><td>2716 to 3016</td><td>response codes of the diagnostic "
        "services. ISOSAEReserved This range of values is reserved by this document for future "
        "definition.</td><td>ISOSAERESRVD</td></tr>",
        "<td>request DTCs whenever the above NRC has been received. This NRC is in general supported by "
        "each diagnostic service (except the services mentioned above), as not otherwise stated in the "
        "data link specific implementation document, therefore it is not listed in the list of applicable "
        "response codes of the diagnostic services.</td></tr>"
        "<tr><td>2716 to 3016</td><td>ISOSAEReserved This range of values is reserved by this document "
        "for future definition.</td><td>ISOSAERESRVD</td></tr>",
    ),
    # Table 70's last rows absorbed the words of Table 71's lead-in ("M definition ... SubFunction"),
    # and what was left of that sentence became a stray paragraph. Both live inside existing blocks, so
    # rewriting them keeps the block numbering (and thus the translation keys) intact.
    (
        "ISO_14229-1-2020",
        "Table 70 rows absorbed the lead-in of Table 71",
        "| #19 | : | • |  |  |\n"
        "| Table 71 | byte#16] | M definition | $0 0_{ 1 6 } \\mathrm { t } 0 \\mathrm { F F }_{ 1 6 }$ SubFunction |  |\n"
        "\n"
        "verifyProofOfOwnershipUnidirectional.\n",
        "| #19 | : | M | $0 0_{ 1 6 } \\mathrm { t } 0 \\mathrm { F F }_{ 1 6 }$ |  |\n"
        "\n"
        "Table 71 specifies the request message definition - SubFunction = verifyProofOfOwnershipUnidirectional.\n",
    ),
    # Table 148 (10.9.4): MinerU kept four orphan fragments of the `31₁₆ requestOutOfRange` row and lost
    # the NRC value, the parameter name and every condition. PDF p142-143 has them in one cell.
    (
        "ISO_14229-1-2020",
        "Table 148 lost the requestOutOfRange row",
        '<tr><td></td><td></td><td colspan="1" rowspan="1">ROOR</td></tr>'
        '<tr><td rowspan="5"></td><td>MaxNumComparisionOfValueEvents;</td></tr>'
        "<tr><td>if the SubFunction is equal to onChangeOfDataIdentifier or onComparisonOfValues and the dataIdentifier number is dynamically defined and</td></tr>"
        "<tr><td>within the range of F20016 – F3FF16; the storeEvent bit is set and</td></tr>"
        "<tr><td>a SubFunction different to startResponseOnEvent was requested;</td></tr>"
        "<tr><td>the eventWindowTime is different to infinite;</td></tr>",
        '<tr><td colspan="1" rowspan="1">3116</td>'
        '<td colspan="1" rowspan="1">requestOutOfRange'
        "The server shall use this response code: "
        "— if it detects an error in the eventTypeRecord parameter; "
        "— if the specified eventWindowTime is invalid; "
        "— if the requested DID is not supported or the DID length exceeds the supported length of the server; "
        "— if a combination of finite event window and storageState equal to storeEvent is requested; "
        "— if the serviceToRespondToRecord has a “suppressPosResponseMessageIndicationBit” set to ‘1’; "
        "— if the serviceToRespondToRecord is larger than the maximum length supported in the server; "
        "— if the serviceToRespondToRecord defines a not supported service "
        "— if the SubFunction is equal to onChangeOfDataIdentifier and the number of active configured "
        "onChangeOfDataIdentifier events of this kind is already equal to MaxNumChangeOfDataIdentfierEvents; "
        "— if the SubFunction is equal to onComparisonOfValues and the number of active configured "
        "onComparisonOfValues events of this kind is already equal to MaxNumComparisionOfValueEvents; "
        "— if the SubFunction is equal to onChangeOfDataIdentifier or onComparisonOfValues and the dataIdentifier "
        "number is dynamically defined and within the range of F20016 – F3FF16; "
        "— the storeEvent bit is set and "
        "— a SubFunction different to startResponseOnEvent was requested; "
        "— the eventWindowTime is different to infinite; "
        "— a non-default session is active."
        '</td><td colspan="1" rowspan="1">ROOR</td></tr>',
    ),
    # Table 318 (12.3.2.3): the DTCMaskRecord cell stops at `…= ISO`; the rest of the paragraph,
    # including the prohibition on groups of DTCs, was dropped. PDF p259 has the whole text.
    (
        "ISO_14229-1-2020",
        "Table 318 DTCMaskRecord paragraph was cut short",
        "by using the decoding of the DTCHighByte, DTCMiddleByte and DTCLowByte according to the ISO 11992-"
        "</td></tr><tr><td>UserDefDTCSnapshotRecordNumber</td></tr>",
        "by using the decoding of the DTCHighByte, DTCMiddleByte and DTCLowByte according to the ISO 11992-4"
        "[9] specification. This format is identified by the DTCFormatIdentifier = ISO_11992-4_DTCFormat, "
        "— by using the decoding of the DTCHighByte, DTCMiddleByte and DTCLowByte according to the ISO 27145-2"
        "[21] specification. This format is identified by the DTCFormatIdentifier = SAE_J2012-DA_VOBD_DTCFormat. "
        "The DTCMaskRecord shall contain only single DTC values. Group of DTC values are prohibited."
        " UserDefDTCSnapshotRecordNumber",
    ),
    # Table 327 (12.3.3.1): both footnote rows and the NOTE that follows the table were dropped.
    # PDF p268.
    (
        "ISO_14229-1-2020",
        "Table 327 lost its C1/C2 footnotes and the following NOTE",
        "</table>\n\nTable 328 specifies the positive response message format of the SubFunction parameter.",
        '<tr><td colspan="5">C1: The DTCAndStatusRecord and the DTCExtDataRecord parameters are only present '
        "if at least one DTCExtDataRecord is available to be reported.</td></tr>"
        '<tr><td colspan="5">C2: The DTCAndStatusRecord and the DTCExtDataRecord parameters are only present '
        "if more than one DTCExtDataRecord is available to be reported.</td></tr>"
        "</table>\n\nNOTE It is up to the implementer to specify that a response will not exceed a length "
        "that it is possible by the used diagnostic communication.\n\n"
        "Table 328 specifies the positive response message format of the SubFunction parameter.",
    ),
    # 4.1 / 4.2 (PDF p14-16): two-column lists of symbols and abbreviations. MinerU set them as one
    # paragraph per entry, turned the p15 part into a pipe table with an empty row, and the line form
    # cannot tell a two-word abbreviation (`IETF RFC`) or `<u>, <v>` from its meaning. Each list becomes
    # one two-column table; this merges paragraphs, so the translation keys of 4.1 / 4.2 change with it.
    (
        "ISO_13400-2-2019",
        "4.1 / 4.2 symbol and abbreviation lists as two-column tables",
        '## 4.1 Symbols\n'
        '\n'
        '<d> payload length, given in bytes\n'
        '\n'
        '<m> number of concurrent DoIP TCP sessions that the client DoIP entity is required to support in order to connect to one or more DoIP entities\n'
        '\n'
        '<n> number of concurrent DoIP TCP sessions that the DoIP entity needs to support in order to accept 1 to N concurrent connections to one or more items of the client DoIP entity\n'
        '\n'
        '<u>, <v> number of individual servers in a vehicle sub-network\n'
        '\n'
        '<w> number of individual DoIP gateways in a vehicle network\n'
        '\n'
        '<x> number of individual in-vehicle network nodes\n'
        '\n'
        '<y> number of individual vehicle DoIP nodes in a vehicle network\n'
        '\n'
        '<z> number of individual vehicle external network nodes\n'
        '\n'
        '## 4.2 Abbreviated terms\n'
        '\n'
        'AL application layer\n'
        '\n'
        'Alt alternative\n'
        '\n'
        'APP application\n'
        '\n'
        'ARP address resolution protocol\n'
        '\n'
        'ASCII American standard code for information interchange\n'
        '\n'
        'Auto-MDI(X) automatic medium-dependent interface crossover\n'
        '\n'
        'CA certificate authority\n'
        '\n'
        '| CAN | controller area network |\n'
        '| --- | --- |\n'
        '| CF | consecutive frame |\n'
        '| DHCP | dynamic host control protocol |\n'
        '| DLL | data link layer |\n'
        '| DNS | domain name system |\n'
        '| DoIP | diagnostic communication over Internet Protocol |\n'
        '| EID | entity identification |\n'
        '| FF | first frame |\n'
        '| FMI | failure mode indicator |\n'
        '| GID | group identification |\n'
        '| GUI | graphical user interface |\n'
        '| GW | gateway |\n'
        '| IANA | Internet assigned numbers authority |\n'
        '| ICMP | Internet control message protocol |\n'
        '| IETF RFC | Internet Engineering Task Force Request for Comments |\n'
        '| IP | Internet protocol |\n'
        '| IPv4 | Internet protocol version 4 (see IETF RFC 791) |\n'
        '| IPv6 | Internet protocol version 6 (see IETF RFC 2460) |\n'
        '| MAC | media access control |\n'
        '| MSC | message sequence chart |\n'
        '| MTU | maximum transport unit |\n'
        '| NDP | neighbour discovery protocol |\n'
        '| NL | network layer |\n'
        '| OSI | open systems interconnection |\n'
        '| PKI | public key Infrastructure |\n'
        '| SA | source address |\n'
        '| SDU | service data unit |\n'
        '| SF | single frame |\n'
        '| SPN | suspect parameter number |\n'
        '| SPP | service primitive parameter |\n'
        '|  |  |\n'
        '| TA | target address |\n'
        '\n'
        'TCP transmission control protocol\n'
        '\n'
        'TL transport layer\n'
        '\n'
        'TLS transport layer security\n'
        '\n'
        'UDP user datagram protocol\n'
        '\n'
        'VIN vehicle identification number (see ISO 3779)\n'
        '\n'
        'VM vehicle manufacturer\n'
        '\n'
        'XOR exclusive or\n'
        '\n',
        '## 4.1 Symbols\n'
        '\n'
        '<table><tr><td>&lt;d&gt;</td><td>payload length, given in bytes</td></tr><tr><td>&lt;m&gt;</td><td>number of concurrent DoIP TCP sessions that the client DoIP entity is required to support in order to connect to one or more DoIP entities</td></tr><tr><td>&lt;n&gt;</td><td>number of concurrent DoIP TCP sessions that the DoIP entity needs to support in order to accept 1 to N concurrent connections to one or more items of the client DoIP entity</td></tr><tr><td>&lt;u&gt;, &lt;v&gt;</td><td>number of individual servers in a vehicle sub-network</td></tr><tr><td>&lt;w&gt;</td><td>number of individual DoIP gateways in a vehicle network</td></tr><tr><td>&lt;x&gt;</td><td>number of individual in-vehicle network nodes</td></tr><tr><td>&lt;y&gt;</td><td>number of individual vehicle DoIP nodes in a vehicle network</td></tr><tr><td>&lt;z&gt;</td><td>number of individual vehicle external network nodes</td></tr></table>\n'
        '\n'
        '## 4.2 Abbreviated terms\n'
        '\n'
        '<table><tr><td>AL</td><td>application layer</td></tr><tr><td>Alt</td><td>alternative</td></tr><tr><td>APP</td><td>application</td></tr><tr><td>ARP</td><td>address resolution protocol</td></tr><tr><td>ASCII</td><td>American standard code for information interchange</td></tr><tr><td>Auto-MDI(X)</td><td>automatic medium-dependent interface crossover</td></tr><tr><td>CA</td><td>certificate authority</td></tr><tr><td>CAN</td><td>controller area network</td></tr><tr><td>CF</td><td>consecutive frame</td></tr><tr><td>DHCP</td><td>dynamic host control protocol</td></tr><tr><td>DLL</td><td>data link layer</td></tr><tr><td>DNS</td><td>domain name system</td></tr><tr><td>DoIP</td><td>diagnostic communication over Internet Protocol</td></tr><tr><td>EID</td><td>entity identification</td></tr><tr><td>FF</td><td>first frame</td></tr><tr><td>FMI</td><td>failure mode indicator</td></tr><tr><td>GID</td><td>group identification</td></tr><tr><td>GUI</td><td>graphical user interface</td></tr><tr><td>GW</td><td>gateway</td></tr><tr><td>IANA</td><td>Internet assigned numbers authority</td></tr><tr><td>ICMP</td><td>Internet control message protocol</td></tr><tr><td>IETF RFC</td><td>Internet Engineering Task Force Request for Comments</td></tr><tr><td>IP</td><td>Internet protocol</td></tr><tr><td>IPv4</td><td>Internet protocol version 4 (see IETF RFC 791)</td></tr><tr><td>IPv6</td><td>Internet protocol version 6 (see IETF RFC 2460)</td></tr><tr><td>MAC</td><td>media access control</td></tr><tr><td>MSC</td><td>message sequence chart</td></tr><tr><td>MTU</td><td>maximum transport unit</td></tr><tr><td>NDP</td><td>neighbour discovery protocol</td></tr><tr><td>NL</td><td>network layer</td></tr><tr><td>OSI</td><td>open systems interconnection</td></tr><tr><td>PKI</td><td>public key Infrastructure</td></tr><tr><td>SA</td><td>source address</td></tr><tr><td>SDU</td><td>service data unit</td></tr><tr><td>SF</td><td>single frame</td></tr><tr><td>SPN</td><td>suspect parameter number</td></tr><tr><td>SPP</td><td>service primitive parameter</td></tr><tr><td>TA</td><td>target address</td></tr><tr><td>TCP</td><td>transmission control protocol</td></tr><tr><td>TL</td><td>transport layer</td></tr><tr><td>TLS</td><td>transport layer security</td></tr><tr><td>UDP</td><td>user datagram protocol</td></tr><tr><td>VIN</td><td>vehicle identification number (see ISO 3779)</td></tr><tr><td>VM</td><td>vehicle manufacturer</td></tr><tr><td>XOR</td><td>exclusive or</td></tr></table>\n'
        '\n',
    ),
    # --- Corrections to the document's own misprints -------------------------------------------
    # The PDF prints these words misspelt. The errata list in
    # `autosar/dm/analysis/ISO_14229-1-2020_Errata.md` records each one with the page it is on; the
    # correction is applied here so a re-conversion cannot bring the misspelling back.
    (
        "ISO_14229-1-2020",
        "errata: 'paramters' → 'parameters' (Table A.1, printed p391)",
        "the format of the paramters do not match",
        "the format of the parameters do not match",
    ),
    (
        "ISO_14229-1-2020",
        "errata: 'SubFuction' → 'SubFunction' (Table A.1, printed p392)",
        "requestSeed and sendKey as SubFuction in the request messages",
        "requestSeed and sendKey as SubFunction in the request messages",
    ),
    (
        "ISO_14229-1-2020",
        "errata: 'temporality not available' → 'temporarily not available' (Table A.1, printed p399)",
        "the requested information is temporality not available",
        "the requested information is temporarily not available",
    ),
    (
        "ISO_14229-1-2020",
        "errata: 'byt #n' → 'byte #n' (Table 81, printed p81)",
        "neededAdditionalParameter [] = [<br>byte#1<br>:<br>byt #n ]",
        "neededAdditionalParameter [] = [<br>byte#1<br>:<br>byte #n ]",
    ),
    (
        "ISO_14229-1-2020",
        "errata: 'verifyWithSpecifcBaudrate' → 'verifyWithSpecificBaudrate' (Table 505, printed p381)",
        "verifyWithSpecifcBaudrate (02₁₆)",
        "verifyWithSpecificBaudrate (02₁₆)",
    ),
    (
        "ISO_14229-1-2020",
        "errata: 'adress' → 'address' (Table C.1, printed p411)",
        "report EDR device adress information",
        "report EDR device address information",
    ),
    # The misspelling occurs twice with near-identical surroundings; the `rowspan` on the preceding
    # cell is what distinguishes the two tables, so each replacement carries it.
    (
        "ISO_14229-1-2020",
        "errata: 'occured' → 'occurred' (Table 4, physical p38 / printed p26)",
        '<td rowspan="3">NegRsp</td><td>NRC=XX₁₆</td><td>Server sends negative response because error occured',
        '<td rowspan="3">NegRsp</td><td>NRC=XX₁₆</td><td>Server sends negative response because error occurred',
    ),
    (
        "ISO_14229-1-2020",
        "errata: 'occured' → 'occurred' (Table 6, physical p38 / printed p26)",
        "<td>NegRsp</td><td>NRC=XX₁₆</td><td>Server sends negative response because error occured",
        "<td>NegRsp</td><td>NRC=XX₁₆</td><td>Server sends negative response because error occurred",
    ),
]


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--apply", action="store_true", help="write the files (default: dry run)")
    ap.add_argument("--raw", action="store_true",
                    help="match against <stem>.raw.md (MinerU's own text) and write <stem>.revised.md")
    args = ap.parse_args(argv)

    by_spec: dict[str, list[tuple[str, str, str]]] = {}
    for spec, why, old, new in FIXES:
        by_spec.setdefault(spec, []).append((why, old, new))

    total = 0
    for spec, fixes in by_spec.items():
        if args.raw:
            source = DOC_DIRS[spec] / f"{spec}.raw.md"
            target = MARKDOWN[spec]
        else:
            source = target = MARKDOWN[spec]
        if not source.exists():
            print(f"  skip {spec}: {source.name} not found")
            continue
        # In --raw mode, start from MinerU's text (or from the revised file if it is already further on).
        text = source.read_text(encoding="utf-8")
        for why, old, new in fixes:
            n = text.count(old)
            if n == 0:
                print(f"  skip {spec}: {why} — already repaired")
                continue
            if n != 1:
                print(f"  SKIP {spec}: {why} — pattern found {n} times")
                continue
            text = text.replace(old, new)
            total += 1
            print(f"  {'fixed' if args.apply else 'would fix'} {spec}: {why}")
        if args.apply and text != source.read_text(encoding="utf-8"):
            target.write_text(text, encoding="utf-8", newline="\n")
    print(f"{total} repair(s) {'applied' if args.apply else 'pending'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

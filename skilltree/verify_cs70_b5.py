#!/usr/bin/env python3
"""cs70-b5 numeric check for the skills that now have banks.

probability-density and normal-distribution are checked by the foundations
verifier. The other skills in this batch are still coming soon.
"""
from verify_cs189_b1 import check_skills
from verify_harness import finish


def main():
    numeric, mismatches, banks = check_skills([
        "probability-density",
        "normal-distribution",
    ])
    finish(numeric, mismatches, banks)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""eecs126-b4 numeric check for the skill that now has a bank.

general-maximum-likelihood is checked by the foundations verifier.
The other skills in this batch are still coming soon.
"""
from verify_cs189_b1 import check_skills
from verify_harness import finish


def main():
    numeric, mismatches, banks = check_skills(["general-maximum-likelihood"])
    finish(numeric, mismatches, banks)


if __name__ == "__main__":
    main()

# Historical audit | Retrospective only

[Original report](Necessity_Pressure_Test_2026-12-24.pdf) · [Complete reproducibility bundle](Necessity_Adversarial_Audit_2026-12-24.zip) · [Decision](decision.json) · [Verification](verification.txt)

The underlying [historical repository edition](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/tree/5adf2c143dab4568eda26090d26c778dc22bafdc) predates this addition. These are the original report and ZIP archived without edits for research continuity. The bundle contains the analyses, scripts, source links, case tables, exclusions, checks and adverse results. Selected tables here can be browsed without extraction. The manifest in this subdirectory is relative to the extracted Necessity_Audit directory. The registration manifest one level up covers the intact ZIP, PDF and all browseable copies.

The two market editions favored repeating the last close over the existing ENT method on aggregate. An exploratory crypto method and a narrow electricity advantage motivated new tests. Removing coal and gas erased the historical electricity lead. These prior observations cannot count again as prospective validation.

Extract into an empty directory. Run with CPython 3.12 on Linux.

```sh
unzip Necessity_Adversarial_Audit_2026-12-24.zip
cd Necessity_Audit
sha256sum -c SHA256SUMS
python3 -B run.py
```

See the extracted README for a full replay using 29 pinned source files and a fresh results directory. Use the pinned source paths or the documented fetch mode. Keep the ZIP unchanged. Earlier references to private assessment describe the original analysis context. This archival copy is for noncommercial research. Third-party terms and attribution still apply, including WDC-SILSO in solar/README.md. The repository software license does not relicense external observations.

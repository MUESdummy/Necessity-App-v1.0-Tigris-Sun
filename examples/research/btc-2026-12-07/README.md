# BTC–USD forecast check for 22 December 2026

This research example freezes five predictions for the Coinbase Exchange BTC–USD daily candle ending at 00:00 UTC on 22 December. The receipt records the input panel digest, issue time, target, estimates and ranges. The score uses the published close for the candle starting on 21 December. The forecast did not qualify for copper.

Run `python3 examples/research/btc-2026-12-07/score.py`. Before the cutoff it returns pending. Once the cutoff passes it requests the exact Coinbase candle, validates the timestamp and values, and computes each prediction's absolute percentage error, interval coverage, interval score and joint hit. Missing or ambiguous prices leave the outcome unresolved. This program requires only Python's standard library. It reads public observations and has no wallet or email integration.

In the frozen production panel, 167 of 256 rolling outcomes fell inside the interval and within 12% of the observed price. On the separate 28-window evaluation, 17 met both conditions. The one-sided 95% Wilson lower bound was 45.24%. The configured eligibility floor is strictly above 70% for both checks.

The original ENT point estimate was $46,915.21. The unchanged-close comparison was $46,390.51. A research variant added lagged five-session momentum for ETH, SPY and GLD. All five forecasts in the receipt must be scored regardless of which one wins.

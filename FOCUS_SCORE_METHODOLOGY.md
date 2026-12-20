# Focus Score

The private report displays a partial score. It divides the sum of weighted fractions by the sum of weights with evidence, multiplies by 100 and rounds once. With no usable components, it displays “Insufficient data”.

| Component | Weight | Fraction |
| --- | ---: | --- |
| Daily goal | 30 | Mean of daily completed seconds divided by the current goal, capped at 1 per day |
| Consistency | 25 | Days with at least 600 seconds divided by days elapsed |
| Countdowns | 20 | Completed divided by ended countdowns started during the period |
| Tasks | 10 | Tasks due during the period completed before the period cutoff divided by tasks due |

The current day counts. Both focus components require at least one valid session. Daily goal additionally requires a positive goal. A missing denominator excludes that component. Distraction management has no reliable observation denominator and is excluded. Missing permissions carry no penalty. A single completed task can therefore produce 100 with little evidence. Never use this score for competitive rankings. Changing the goal recalculates historical scores.

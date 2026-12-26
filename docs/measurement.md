# Measuring a bubble stream

[Back to CO₂ Bubble Rate](../README.md)

## Set up the view

Keep the camera still, use steady lighting and let focus settle. A box just above the outlet usually isolates the rising bubble better than a box around the whole chamber. Keep the moving water surface outside the box.

| What you see | What to try |
| --- | --- |
| Bubbles are dark against a bright background | Switch from **Bright flashes** to **Light or dark motion**. Watch for extra peaks from moving edges. |
| Multiple mint dots per release | Make the box smaller or reduce Manual sensitivity. Check that **Filter faint repeat flashes** is enabled. |
| Visible releases with no dot | Increase Manual sensitivity. Check hollow circles and try turning off the faint repeat filter. |
| Trigger changes with lighting | Let Auto settle, then use **Lock**. Phone focus and exposure may still change. |
| Low fps or a blank picture | Add light for camera capture. For files, try an H.264 MP4 if the device cannot decode HEVC. |

Check one release against one dot, then compare with a timed manual count for 30–60 seconds. **Total peaks** covers the session. The graph and both rates cover only the latest five seconds. A change of box or detector settings resets the measurement.

## How the rate works

The detector samples a 32 × 32 grid. A one-second warmup establishes a baseline. Auto smooths its trigger separately from the graph scale. The detector follows a rise to its maximum and marks the original peak frame when the signal falls. It accepts uneven spacing.

The default minimum interval is 80 ms. The optional faint-repeat filter can ignore a second peak no more than half as high as the preceding one if the gap is shorter than 150 ms minus one frame, capped at 130 ms. A previous short gap prevents repeated filtering of a fast train.

With N peaks in the window, the minute estimate is **60 × (N − 1) ÷ seconds from first to last peak**. Divide by 60 for the per-second rate. Taps use the same calculation on their own timestamps. A warning can accompany a visible optical rate. A missing reading does not establish zero flow.

## What was tested

- **One aquarium recording.** Frame-by-frame review found 53 apparent releases in 9.105 seconds. Counting 39 complete intervals between like phases over 6.667 seconds gave about 351/min. The camera moved, and a fixed box missed part of the stream. In the reviewed 3–6 second section, Auto matched 17 marked candidates plus a feature already rising at the first frame. This short recording cannot establish accuracy across devices or flow rates.
- **Synthetic peaks.** At 30 and 60 fps, the variable-height, width and spacing tests each found all 47 generated peaks. A simulated 280/min stream with a faint second flash every sixth pulse read about 323/min without the filter and 280–281/min with it.
- **Known errors.** Alternating missing peaks can make 300/min look like 150/min. Strong secondary flashes and background movement can add peaks. Very brief pulses can vanish between frames. The 50 and 400/min endpoints can produce boundary warnings.
- **Interface and packaging.** Desktop Chrome tests used phone-sized layouts, a simulated camera and a local H.264 copy. The Android debug build passed signature and alignment checks. The full range has not been validated on physical phones.

## Repeat the checks

Run `node tools/test.cjs` at the repository root. The tests write JSON reports to `test-results/`. The stability test compares saved numerical traces from 0.4.0 and 0.6.0, then exercises the current detector on synthetic inputs. The original recording is omitted for privacy.

Bubble counts cannot determine gas volume or dissolved CO₂ concentration. This app does not adjust aquarium equipment.

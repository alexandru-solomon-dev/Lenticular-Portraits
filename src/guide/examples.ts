export const groups = ['Print checks', 'Lens alignment', 'Portrait views', 'Full A4 prints'] as const
type Group = typeof groups[number]
interface Example {
  id: string
  group: Group
  title: string
  instruction: string
  expected: string
  fault: string
  cause: string
  check: string
  source?: [string, string]
}

export const examples: Example[] = [
  {
    id: 'print-scale', group: 'Print checks', title: 'Page scale',
    instruction: 'Put a physical ruler against each 100 mm ruler on the calibration print. Start at the zero tick.',
    expected: 'The printed end tick meets the 100 mm mark on the physical ruler.',
    fault: 'Both zero ticks line up, but this printed ruler ends at 95 mm.',
    cause: 'Fit-to-page can shrink the entire sheet. Borderless expansion can enlarge it. A different error on each axis can also point to paper feed or driver settings.',
    check: 'Measure X and Y separately. Select A4 and Actual size (100%), disable fit and expansion, then print the same sheet again.',
    source: ['Adobe · PDF print scaling', 'https://helpx.adobe.com/uk/acrobat/desktop/print-documents/set-up-and-print-pdfs/page-size.html']
  },
  {
    id: 'raster-size', group: 'Print checks', title: 'Raster size',
    instruction: 'Once the page rulers pass, measure between the centres of the raster crosses. Check both axes.',
    expected: 'The centres are 50.8 mm apart. At 720 PPI, that span contains 1,440 source pixels.',
    fault: 'The page ruler passes, but the same 1,440 pixels span only 48.3 mm in this example.',
    cause: 'The raster has been placed at a different physical size. This can happen when artwork is extracted, resized or placed again in another application.',
    check: 'Print the original PDF directly. Enter the measured cross spacing in Record measurements to see the effective image PPI along that axis.'
  },
  {
    id: 'stripe-detail', group: 'Print checks', title: 'Stripe detail',
    instruction: 'Use a loupe on the stripe patches without the lens. Compare both stripe directions, especially the patch marked Job.',
    expected: 'At the width needed for the job, individual dark lines and light gaps are distinct.',
    fault: 'The finest lines merge into grey. Coarser lines can still appear separate.',
    cause: 'Resampling, ink spread, or the detail the printer and paper can resolve may close narrow gaps. A correct ruler reading alone cannot detect this.',
    check: 'Compare the Job patch with the coarser patches. If the job stripes merge, try fewer views to widen them. Reprint with the same paper and intended quality setting.'
  },
  {
    id: 'mounting-skew', group: 'Lens alignment', title: 'Mounting skew',
    instruction: 'These examples use vertical lenses. Compare corresponding points on the top and bottom guides while tilting. For horizontal lenses, compare left and right.',
    expected: 'Both guides change tone together as you tilt. A single ridge tracks the same reference line from end to end.',
    fault: 'At this angle the top guide can be dark while the bottom guide is light. One switches before the other.',
    cause: 'A sheet rotated relative to the printed stripes samples a different part of a stripe at each end of a ridge.',
    check: 'Lay the sheet smooth side down. Follow a solid reference line with one ridge, rotate in small steps, then tilt again. Check the centre and both edges before mounting.',
    source: ['Triaxes · Aligning the sheet', 'https://triaxes.com/docs/legend/Legend-en/41Makingalenticularflipphoto.html']
  },
  {
    id: 'pitch-drift', group: 'Lens alignment', title: 'Pitch drift',
    instruction: 'At the intended viewing distance, watch one numbered pitch band through the lens. Move the tilt slider to see how it switches across its width.',
    expected: 'The entire band changes from dark to light together.',
    fault: 'A light or dark region travels across the band. Its two ends reach the transition at different angles.',
    cause: 'A small mismatch between printed stripe spacing and the lens pitch accumulates across the sheet. Print scaling or a different viewing distance can contribute.',
    check: 'Check ruler scale and rotation first. Then run a fine sweep around the most uniform band. Verify the saved pitch on a strip spanning the full artwork.',
    source: ['Triaxes · Reading a pitch test', 'https://triaxes.com/docs/Pitch-test-en/Description.html']
  },
  {
    id: 'ghosting', group: 'Portrait views', title: 'Ghosting',
    instruction: 'Hold the proof near the centre of one view. Inspect a high-contrast feature such as an eye, hairline or collar.',
    expected: 'One view dominates. The eye and jawline have a single, clear contour.',
    fault: 'A faint second eye and jaw remain visible at the same viewing angle.',
    cause: 'Light from a neighbouring view reaches the eye. Pitch error, mounting skew and limited optical separation can contribute. Large differences between views make the second contour easier to see.',
    check: 'First scrub the source views individually. If each is sharp, check scale, pitch and mounting guides. Try a two-view proof to see whether wider stripes improve separation.',
    source: ['Triaxes · Lenticular print troubleshooting', 'https://triaxes.com/faq/photo-products/']
  },
  {
    id: 'view-order', group: 'Portrait views', title: 'View order',
    instruction: 'Scrub slowly from one camera position to the next. Follow the foreground object against the vertical lines behind it.',
    expected: 'The foreground object advances in consistent steps through views 1, 2, 3, 4 and 5.',
    fault: 'Views 3 and 4 have traded places. The foreground jumps forward, back, then forward again.',
    cause: 'An out-of-order camera frame interrupts the look-around sequence. Uneven spacing between camera positions can also make motion jump.',
    check: 'Scrub the source views in Interlacer and fix any jumps in camera angle. Open 3D print preview and drag from left to right. If the whole sequence runs backwards, turn on Reverse print direction and proof a strip.'
  },
  {
    id: 'a4-wide-bands', group: 'Full A4 prints', title: 'Wide repeating bands',
    instruction: 'With the sheet flat, follow the same feature from left to right at your intended viewing distance. Tilt slowly.',
    expected: 'The portrait and both mounting rails switch together across the page.',
    fault: 'Alternating columns show different views. The boundaries travel sideways as you tilt.',
    cause: 'A pitch mismatch accumulates across the width. A small error that fits within one view on a postcard can cross several views on A4. Print scaling can create the same symptom.',
    check: 'Measure both rulers first. Align the sheet, refine the pitch, then test a strip spanning the final width. Look for one clean switch from left edge to right edge.',
    source: ['Triaxes · Reading a pitch test', 'https://triaxes.com/docs/Pitch-test-en/Description.html']
  },
  {
    id: 'a4-diagonal', group: 'Full A4 prints', title: 'Diagonal sweeps',
    instruction: 'Compare the same horizontal position on the top rail, the portrait and the bottom rail.',
    expected: 'A feature near the top changes view at the same tilt as the area directly below it.',
    fault: 'A slanted transition cuts across the face. The upper and lower rails switch at different points.',
    cause: 'A small rotation introduces a change along the ridges. Combined with a pitch mismatch across the ridges, the boundary can run diagonally.',
    check: 'Before attaching the lens, rotate it in small steps until the rails agree. If straight bands still travel across the width, check pitch and page scale next.',
    source: ['Triaxes · Mounting a flip print', 'https://triaxes.com/docs/legend/Legend-en/41Makingalenticularflipphoto.html']
  },
  {
    id: 'a4-curved', group: 'Full A4 prints', title: 'Curved or bowed bands',
    instruction: 'Trace one transition from the top of the sheet to the bottom. Watch whether the centre bends away from the ends.',
    expected: 'The centre of the sheet changes view along with its edges.',
    fault: 'A transition bows around the centre. One corner may look aligned while the opposite half still drifts.',
    cause: 'The registration error varies over the page. Possible contributors include curled paper, a bowed lens or local distortion of the printed raster. The curve alone cannot identify which.',
    check: 'Lay the loose assembly on a flat surface. Try a second sheet on the same print, then a fresh print under the first sheet. See which component the curve follows.'
  },
  {
    id: 'a4-moire', group: 'Full A4 prints', title: 'Fine moiré ripples',
    instruction: 'Look for a fine ripple across otherwise smooth tones. Compare the assembled sheet with the uncovered paper.',
    expected: 'Smooth areas stay smooth as the image changes view.',
    fault: 'A repeating ripple lies over the image. In this example it appears through the lens and shifts with tilt.',
    cause: 'Two fine patterns can interfere. Lens ridges and the printed dot pattern are one possible pair. Source texture, scanning and photographing the print can also produce moiré.',
    check: 'Inspect the physical print directly, then lift the lens. If the ripple survives on bare paper, compare the source and a plain-tone test patch. If it appears only in a phone photo, vary the camera distance.',
    source: ['Triaxes · Moiré during alignment', 'https://triaxes.com/docs/legend/Legend-en/41Makingalenticularflipphoto.html']
  },
  {
    id: 'a4-local-patch', group: 'Full A4 prints', title: 'An isolated ghost patch',
    instruction: 'Watch the edge of the affected region while you tilt. Compare the portrait with both mounting rails.',
    expected: 'The portrait resolves evenly across the sheet at the centre of a view.',
    fault: 'One oval region shows a second outline. The surrounding image and the distant rails still switch cleanly.',
    cause: 'A local loss of contact, a pocket of air, or a damaged region of lens can affect a small area. A ghost already present in one source view can also look local.',
    check: 'Inspect each source view. Before mounting, lift and reseat the lens, then try moving it slightly. Check whether the patch follows the lens, the paper or the position of the gap.'
  },
  {
    id: 'a4-print-lines', group: 'Full A4 prints', title: 'Fixed horizontal lines',
    instruction: 'Lift the lens and inspect a smooth, inked area. Follow one pale line to see whether it stays at the same height.',
    expected: 'There are no pale rows crossing the portrait on bare paper.',
    fault: 'Thin pale lines cross both views at fixed heights. They are still visible with the lens lifted.',
    cause: 'The defect may already be in the print. On an inkjet, missing nozzles, media settings, paper transport or head alignment can produce bands.',
    check: 'Print a plain-tone patch on the same paper and run the printer’s nozzle check. If the lines recur on that patch, resolve the print-quality issue before tuning lens pitch.',
    source: ['Epson · Lines in a printout', 'https://files.support.epson.com/docid/cpd5/cpd58148/source/printers/source/troubleshooting/reference/problem_banding.html']
  }
]


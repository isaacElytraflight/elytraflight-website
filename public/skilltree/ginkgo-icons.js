/* Ginkgo badge icons. One map: id -> line path in a 16x16 box.
   A course, chapter, or skill id here overrides the discipline it hangs on.
   Swap a path in this map to change an icon. The renderer only strokes it. */
(function (root) {
  root.GinkgoLabelIcons = {
    'default': 'M8 2.5 L13.5 8 L8 13.5 L2.5 8 Z',
    'pure-math': 'M3.5 13.5 V3.5 H13.5 M3.5 7.5 H7.5 V3.5',
    'eng-math': 'M3 13 H14 M3 13 V3 M4 11 C7 11 8 6 11 5 H14',
    'physics': 'M8 2.5 A5.5 5.5 0 1 1 7.99 2.5 M11.6 4.4 L13.8 2.4',
    'mechanical': 'M3 12 L8 7 H13 M8 7 V12',
    'electrical': 'M2 8 H4 L6 3 L8 13 L10 3 L12 13 L14 8',
    'cs': 'M3 4 H8 V12 M8 8 H13'
  };
})(typeof window !== 'undefined' ? window : globalThis);

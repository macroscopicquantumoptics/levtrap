/**
 * What a sentence for a newcomer must not hold (#113): TeX, symbols, a
 * formula, or a word only a physicist knows. The tests of the explanations'
 * first sentences (formulas.test.ts) and of the things to try (tries.test.ts)
 * use it.
 */
export const NOT_PLAIN =
  /[\\_^=√∑∮γΓΩσκ]|\b(Mathieu|eigen\w*|pseudopotential|Knudsen|Mie|multipole|tensor|curl|phonons?|quanta|quantum|dipoles?|harmonic)\b/iu;

// subset-font 2.10.0 ships no types; this is the part of its interface the build uses (its README).
declare module 'subset-font' {
  export interface SubsetOptions {
    targetFormat?: 'sfnt' | 'truetype' | 'woff' | 'woff2'
    /** The layout features to keep; all of them when left out. */
    keepFeatures?: string[]
    variationAxes?: Record<string, number | { min: number; max: number; default?: number }>
  }
  // eslint-disable-next-line no-restricted-syntax -- the package's only export is its default
  export default function subsetFont(
    font: Buffer,
    text: string,
    options?: SubsetOptions,
  ): Promise<Buffer>
}

// A photograph, from the image pipeline's output only (W2; architecture section 8). The hero is
// fetched at once with high priority and preloaded by the shell from the same set; every other
// image is lazy.
import type { ReactElement } from 'react'
import type { ImageSet } from '../images/pipeline.js'

export interface PictureProps {
  image: ImageSet
  alt: string
  hero?: boolean
  /** Replaces the set's `sizes` where the same set is laid out smaller (the about page head). */
  sizes?: string
  /** In the first screen but not the hero: neither lazy nor high priority. */
  eager?: boolean
}

export function Picture({
  image,
  alt,
  hero = false,
  sizes = image.sizes,
  eager = false,
}: PictureProps): ReactElement {
  return (
    <picture>
      {image.sources.map((s) => (
        <source key={s.type} type={s.type} srcSet={s.srcset} sizes={sizes} />
      ))}
      <img
        src={image.src}
        srcSet={image.srcset}
        sizes={sizes}
        width={image.width}
        height={image.height}
        alt={alt}
        decoding="async"
        {...(hero ? { fetchPriority: 'high' as const } : eager ? {} : { loading: 'lazy' as const })}
      />
    </picture>
  )
}

/** The `<link rel=preload>` for a hero picture: the same set and sizes as its first source. */
export function PreloadImage({ image }: { image: ImageSet }): ReactElement {
  return (
    <link
      rel="preload"
      as="image"
      type={image.preload.type}
      imageSrcSet={image.preload.imagesrcset}
      imageSizes={image.preload.imagesizes}
      fetchPriority="high"
    />
  )
}

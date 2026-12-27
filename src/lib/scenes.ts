import heroMehendi from '../assets/hero-mehendi.webp'
import heroReception from '../assets/hero-reception.webp'
import heroWedding from '../assets/hero-wedding.webp'

/** Each event's own welcome picture. The trial run shows the wedding's. */
export const SCENES: Record<string, { src: string; alt: string }> = {
  mehendi: {
    src: heroMehendi,
    alt: 'A hand-painted picture of Gauri, in a yellow lehenga showing her mehendi, and Adi, in a white kurta, sitting under a tree hung with marigolds, with a steam train crossing the mustard fields behind them',
  },
  wedding: {
    src: heroWedding,
    alt: 'A hand-painted picture of Gauri in a maroon silk saree and Adi in a cream veshti, in jasmine garlands, walking hand in hand toward a tiled-roof mandapam between lotus ponds',
  },
  reception: {
    src: heroReception,
    alt: 'A hand-painted picture of Gauri in a pink saree and Adi in a suit walking hand in hand through a garden of lanterns and marigolds at dusk',
  },
}

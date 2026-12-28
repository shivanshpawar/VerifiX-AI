import { ImageUp, BrainCircuit, BookCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import CardSection from './CardSection'

export default function Process() {
  return <CardSection id="how-it-works" heading="How VerifiX Works"
    description={<>
      <span className="hidden md:inline">Check an image for manipulation in three steps. </span>Before you upload, review{' '}
      <Link className="underline" to="/privacy">how we handle your data</Link>.
    </>}
    cards={[
      {
        icon: ImageUp,
        title: 'Upload an Image',
        summary: 'JPG, PNG, GIF or WebP. Up to 10 MiB and 24 MP across frames.',
        copy: 'Choose a JPG, PNG, GIF, or WebP file up to 10 MiB and 24 megapixels across all frames. Use the original file if you have it.',
      },
      {
        icon: BrainCircuit,
        title: 'Run the Scan',
        summary: 'Tap “Analyze image” and keep this page open while the scan runs.',
        copy: 'Select “Analyze image” and keep the page open while VerifiX checks the image for signs of manipulation.',
      },
      {
        icon: BookCheck,
        title: 'Read Your Report',
        summary: 'See which checks raised concerns and what to verify next.',
        copy: 'Start with the verdict, then review any checks that raised concerns. Follow the recommended next step before relying on the image.',
      },
    ]} />
}
